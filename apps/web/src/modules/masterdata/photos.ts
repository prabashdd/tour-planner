/**
 * Photos of a hotel or an attraction, looked up on Google Places (Places API, new) while an Agent plans a tour.
 *
 * Nothing is stored: the lookup finds the place by name, returns references to its photos, and the picture bytes are
 * fetched one by one when the Agent opens the gallery (see the image route). Google's terms allow keeping a place's id, not
 * its content, so the only thing kept is a short in-memory note of "this place has N photos" to save repeat lookups.
 *
 * Off by default: it needs the Places API key (Settings > Google services). A place with no photos, or a result that does not look like the place we
 * asked about, yields nothing, and the gallery button is simply not shown.
 */
import { eq } from "drizzle-orm";
import { getSecret, getSetting } from "@/modules/settings/server";
import { getDb } from "@/modules/shared/server";
import { attraction, destination, property } from "./schema";

export type PhotoKind = "property" | "attraction";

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

/** Find the place on Google and list its photos. */
export async function searchPlacePhotos(asked: { name: string; area: string }, config: PlacesConfig, fetchImpl: Fetch = fetch): Promise<PlacePhotos | null> {
  const response = await fetchImpl(`${config.baseUrl}/v1/places:searchText`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": config.apiKey, "X-Goog-FieldMask": "places.id,places.displayName,places.photos" },
    body: JSON.stringify({ textQuery: `${asked.name}, ${asked.area}, Sri Lanka`, maxResultCount: 1, regionCode: "LK" }),
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!response.ok) return null;
  const body = (await response.json()) as { places?: { displayName?: { text?: string }; photos?: { name?: string; widthPx?: number; heightPx?: number; authorAttributions?: { displayName?: string }[] }[] }[] };
  const place = body.places?.[0];
  const title = place?.displayName?.text ?? "";
  if (!place || !looksLikeSame(asked.name, title)) return null;
  const photos: PlacePhoto[] = (place.photos ?? [])
    .filter((p): p is { name: string; widthPx?: number; heightPx?: number; authorAttributions?: { displayName?: string }[] } => typeof p.name === "string" && PHOTO_NAME.test(p.name))
    .slice(0, MAX_PHOTOS)
    .map((p) => ({ name: p.name, widthPx: p.widthPx ?? 0, heightPx: p.heightPx ?? 0, author: p.authorAttributions?.[0]?.displayName ?? null }));
  return photos.length ? { place: title || asked.name, photos } : null;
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

// ---- what to ask for, by the hotel's or attraction's id --------------------------------------------------------------

async function subject(kind: PhotoKind, id: number): Promise<{ name: string; area: string } | null> {
  const db = getDb();
  if (kind === "property") {
    const [row] = await db.select({ name: property.name, area: destination.name }).from(property).innerJoin(destination, eq(destination.id, property.destinationId)).where(eq(property.id, id)).limit(1);
    return row ?? null;
  }
  const [row] = await db.select({ name: attraction.name, area: destination.name }).from(attraction).innerJoin(destination, eq(destination.id, attraction.destinationId)).where(eq(attraction.id, id)).limit(1);
  return row ?? null;
}

const REMEMBER_MS = 30 * 60 * 1000;
const remembered = new Map<string, { at: number; value: PlacePhotos | null }>();

/** Photos for a hotel or attraction, or null (not set up, not found, nothing that matches). */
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
    value = await searchPlacePhotos(asked, config, fetchImpl);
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
