/**
 * Photos of a destination or an attraction, looked up on Google Places (Places API, new) while an Agent plans a tour (hotels have no photos: the Agent's
 * button opens the hotel's own website instead, ADR 0022; destinations were added by ADR 0023).
 *
 * Google's content is never stored: the picture bytes are fetched one by one while someone looks (see the image routes). Google's terms allow keeping a
 * place's id, so that is kept (ADR 0019): the place is found by name once, and from then on its photos are listed with its id, which Google bills at no
 * charge. Only the pictures themselves are billed. A short in-memory note of "this place has N photos" saves repeat lists within half an hour.
 *
 * Off by default: it needs the Places API key (Settings > Google services). A place with no photos, or a result that does not look like the place we
 * asked about, yields nothing, and the gallery button is simply not shown.
 */
import { eq } from "drizzle-orm";
import { getSecret, getSetting } from "@/modules/settings/server";
import { getDb } from "@/modules/shared/server";
import { attraction, destination } from "./schema";

export type PhotoKind = "destination" | "attraction";

export type PlacePhoto = {
  /** Google's reference to the picture ("places/<id>/photos/<id>"): handed back to the image route to fetch it. */
  name: string;
  widthPx: number;
  heightPx: number;
  /** Who took it, as Google asks us to show. */
  author: string | null;
};

export type PlacePhotos = { place: string; photos: PlacePhoto[] };

type Env = Record<string, string | undefined>;

export type PlacesConfig = { apiKey: string; baseUrl: string };

/** The API key from the environment (and, for tests, a base address), or null: the fallback when no key is saved in Settings. */
export function placesConfig(env: Env = process.env): PlacesConfig | null {
  const apiKey = env.GOOGLE_PLACES_API_KEY?.trim();
  if (!apiKey) return null;
  return { apiKey, baseUrl: (env.GOOGLE_PLACES_BASE_URL?.trim() || "https://places.googleapis.com").replace(/\/+$/, "") };
}

/**
 * The key and base address when photos are switched on AND a key is set (Settings > Google services, or the environment variable
 * as a fallback), otherwise null.
 */
export async function activePlacesConfig(env: Env = process.env): Promise<PlacesConfig | null> {
  if (!(await getSetting("system.place_photos_enabled"))) return null;
  const apiKey = await getSecret("google.places_api_key", env);
  if (!apiKey) return null;
  return { apiKey, baseUrl: (env.GOOGLE_PLACES_BASE_URL?.trim() || "https://places.googleapis.com").replace(/\/+$/, "") };
}

const MAX_PHOTOS = 10;
export const PHOTO_NAME = /^places\/[A-Za-z0-9_-]{1,200}\/photos\/[A-Za-z0-9_-]{1,2000}$/;

/** Words that say what kind of place it is, not which one: ignored when checking that Google found the right place. */
const GENERIC = new Set(["hotel", "resort", "villa", "villas", "the", "and", "of", "in", "at", "a", "tour", "tours", "entrance", "entry", "fee", "fees", "ticket", "tickets", "charges", "charge", "ride", "visit", "garden", "gardens", "park", "national", "safari", "boat", "jeep", "temple", "museum", "type", "advance", "non", "saga", "rtw", "petty", "cash", "sri", "lanka"]);
const tokens = (text: string) => text.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 2 && !GENERIC.has(w));

/** True when the place Google returned plausibly is the one asked for: they share a distinctive word. */
export function looksLikeSame(asked: string, found: string): boolean {
  const want = tokens(asked);
  const got = new Set(tokens(found));
  if (!want.length) return true; // nothing distinctive to compare (for example "Colombo City Tour"): take Google's best match
  return want.some((w) => got.has(w));
}

type Fetch = typeof fetch;

/** Google's id of a place: letters, digits, dashes and underscores. */
export const PLACE_ID = /^[A-Za-z0-9_-]{1,300}$/;

/**
 * Find the place on Google by name and area, and return its id when it looks like the place asked for. This is the one request that asks for the place's name
 * (to check it is the right place), so it is billed at Google's Text Search Pro rate; it is made once per place, because the id is kept.
 */
export async function findPlaceId(asked: { name: string; area: string }, config: PlacesConfig, fetchImpl: Fetch = fetch): Promise<string | null> {
  const response = await fetchImpl(`${config.baseUrl}/v1/places:searchText`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": config.apiKey, "X-Goog-FieldMask": "places.id,places.displayName" },
    body: JSON.stringify({ textQuery: [asked.name, asked.area, "Sri Lanka"].filter((p) => p.trim() !== "").join(", "), maxResultCount: 1, regionCode: "LK" }),
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!response.ok) return null;
  const body = (await response.json()) as { places?: { id?: string; displayName?: { text?: string } }[] };
  const place = body.places?.[0];
  if (!place?.id || !PLACE_ID.test(place.id) || !looksLikeSame(asked.name, place.displayName?.text ?? "")) return null;
  return place.id;
}

/**
 * The photos of a place we know the id of. Only the id and photo fields are asked for, which Google bills as its free "ID fields" request. "gone" means
 * Google no longer knows that id (place ids can go out of date), so the caller finds the place again.
 */
export async function placeDetailsPhotos(placeId: string, config: PlacesConfig, fetchImpl: Fetch = fetch): Promise<PlacePhoto[] | "gone" | null> {
  if (!PLACE_ID.test(placeId)) return "gone";
  const response = await fetchImpl(`${config.baseUrl}/v1/places/${placeId}`, {
    headers: { "X-Goog-Api-Key": config.apiKey, "X-Goog-FieldMask": "id,photos" },
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (response.status === 404) return "gone";
  if (!response.ok) return null;
  const body = (await response.json()) as { photos?: { name?: string; widthPx?: number; heightPx?: number; authorAttributions?: { displayName?: string }[] }[] };
  return (body.photos ?? [])
    .filter((p): p is { name: string; widthPx?: number; heightPx?: number; authorAttributions?: { displayName?: string }[] } => typeof p.name === "string" && PHOTO_NAME.test(p.name))
    .slice(0, MAX_PHOTOS)
    .map((p) => ({ name: p.name, widthPx: p.widthPx ?? 0, heightPx: p.heightPx ?? 0, author: p.authorAttributions?.[0]?.displayName ?? null }));
}

/** One picture, fetched on demand and passed straight through (never saved). Only references we handed out are accepted. */
export async function fetchPlacePhoto(name: string, widthPx: number, config: PlacesConfig, fetchImpl: Fetch = fetch): Promise<{ bytes: ArrayBuffer; contentType: string } | null> {
  if (!PHOTO_NAME.test(name)) return null;
  const width = Math.min(1600, Math.max(64, Math.round(widthPx) || 800));
  const response = await fetchImpl(`${config.baseUrl}/v1/${name}/media?maxWidthPx=${width}`, { headers: { "X-Goog-Api-Key": config.apiKey }, signal: AbortSignal.timeout(10000), cache: "no-store" });
  const contentType = response.headers.get("content-type") ?? "";
  if (!response.ok || !contentType.startsWith("image/")) return null;
  return { bytes: await response.arrayBuffer(), contentType };
}

// ---- what to ask for, by the destination's or attraction's id --------------------------------------------------------------

type Subject = { name: string; area: string; placeId: string | null };

async function subject(kind: PhotoKind, id: number): Promise<Subject | null> {
  const db = getDb();
  if (kind === "destination") {
    const [row] = await db.select({ name: destination.name, placeId: destination.googlePlaceId }).from(destination).where(eq(destination.id, id)).limit(1);
    return row ? { name: row.name, area: "", placeId: row.placeId } : null; // a destination is the area itself
  }
  const [row] = await db.select({ name: attraction.name, area: destination.name, placeId: attraction.googlePlaceId }).from(attraction).innerJoin(destination, eq(destination.id, attraction.destinationId)).where(eq(attraction.id, id)).limit(1);
  return row ?? null;
}

/** Keep (or clear) the Google id of a place. It is the one piece of Google's data we are allowed to store. */
async function rememberPlaceId(kind: PhotoKind, id: number, placeId: string | null): Promise<void> {
  const db = getDb();
  if (kind === "destination") await db.update(destination).set({ googlePlaceId: placeId }).where(eq(destination.id, id));
  else await db.update(attraction).set({ googlePlaceId: placeId }).where(eq(attraction.id, id));
}

const REMEMBER_MS = 30 * 60 * 1000;
const remembered = new Map<string, { at: number; value: PlacePhotos | null }>();

/**
 * Photos for a destination or an attraction, or null (not set up, not found, nothing that matches). With the place's id on file the list of photos is a free request;
 * without it the place is found by name first (once) and its id is kept. An id that Google no longer knows is dropped and the place is found again.
 */
export async function placePhotos(kind: PhotoKind, id: number, env: Env = process.env, fetchImpl: Fetch = fetch): Promise<PlacePhotos | null> {
  const config = await activePlacesConfig(env);
  if (!config || !Number.isInteger(id) || id < 1) return null;
  const key = `${kind}:${id}`;
  const hit = remembered.get(key);
  if (hit && Date.now() - hit.at < REMEMBER_MS) return hit.value;
  const asked = await subject(kind, id);
  if (!asked) return null;
  let value: PlacePhotos | null = null;
  try {
    let placeId = asked.placeId;
    let photos = placeId ? await placeDetailsPhotos(placeId, config, fetchImpl) : null;
    if (!placeId || photos === "gone") {
      placeId = await findPlaceId(asked, config, fetchImpl);
      if (placeId) await rememberPlaceId(kind, id, placeId);
      else if (asked.placeId) await rememberPlaceId(kind, id, null);
      photos = placeId ? await placeDetailsPhotos(placeId, config, fetchImpl) : null;
    }
    if (placeId && photos === null) return null; // Google could not answer just now: try again next time
    value = Array.isArray(photos) && photos.length ? { place: asked.name, photos } : null;
  } catch {
    return null; // a slow or unavailable Google is not remembered: try again next time
  }
  remembered.set(key, { at: Date.now(), value });
  return value;
}

/** Test hook: forget what was remembered. */
export function forgetPlacePhotos(): void {
  remembered.clear();
}
