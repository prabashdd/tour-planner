import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetDatabase } from "@/test/db";
import { saveSettings } from "@/modules/settings/server";
import { getDb } from "@/modules/shared/server";
import { attraction, destination, property } from "./schema";
import { activePlacesConfig, forgetPlacePhotos, placePhotos } from "./photos";

const ENV = { GOOGLE_PLACES_API_KEY: "k", GOOGLE_PLACES_BASE_URL: "https://places.example" };

/** Google as the app sees it: a search that returns an id, and a details request that returns photos. */
function google(title: string, photos = 2) {
  return vi.fn(async (url: string | URL | Request, ...rest: unknown[]) => {
    void rest;
    const u = String(url);
    if (u.endsWith(":searchText")) return new Response(JSON.stringify({ places: [{ id: "ChIJtest1", displayName: { text: title } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
    return new Response(JSON.stringify({ id: "ChIJtest1", photos: Array.from({ length: photos }, (_, i) => ({ name: `places/ChIJtest1/photos/n${i}`, widthPx: 100, heightPx: 80 })) }), { status: 200, headers: { "Content-Type": "application/json" } });
  });
}

let hotelId: number;
let templeId: number;

beforeEach(async () => {
  await resetDatabase();
  forgetPlacePhotos();
  const db = getDb();
  const [kandy] = await db.insert(destination).values({ name: "Kandy" }).returning();
  const [hotel] = await db.insert(property).values({ name: "Hill Hotel", destinationId: kandy!.id, starRating: 4, rated: true, checkInTime: "14:00", checkOutTime: "11:00", source: "MANUAL" }).returning();
  const [temple] = await db.insert(attraction).values({ destinationId: kandy!.id, name: "Temple of the Tooth", pricingMethod: "PER_PERSON", visitMinutes: 90 }).returning();
  hotelId = hotel!.id;
  templeId = temple!.id;
});

describe("photos of a chosen hotel or attraction", () => {
  it("finds the place by name with its destination once, keeps its id, and shows nothing when no key is set", async () => {
    const fetchMock = google("Hill Hotel Kandy");
    expect(await placePhotos("property", hotelId, {}, fetchMock as unknown as typeof fetch)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();

    const photos = await placePhotos("property", hotelId, ENV, fetchMock as unknown as typeof fetch);
    expect(photos?.photos).toHaveLength(2);
    expect(photos?.place).toBe("Hill Hotel"); // our own name for it
    expect(JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).textQuery).toBe("Hill Hotel, Kandy, Sri Lanka");
    const [hotel] = await getDb().select({ id: property.googlePlaceId }).from(property).where(eq(property.id, hotelId));
    expect(hotel!.id).toBe("ChIJtest1"); // the place id is the one thing of Google's that is kept
    const temple = await placePhotos("attraction", templeId, ENV, google("Sri Dalada Maligawa", 3) as unknown as typeof fetch);
    expect(temple).toBeNull(); // Google found a place that shares no word with the name asked for
    const [t] = await getDb().select({ id: attraction.googlePlaceId }).from(attraction).where(eq(attraction.id, templeId));
    expect(t!.id).toBeNull(); // and nothing is kept for it
  });

  it("with the id on file, lists the photos with the free request and never searches again", async () => {
    await placePhotos("property", hotelId, ENV, google("Hill Hotel") as unknown as typeof fetch);
    forgetPlacePhotos(); // a new server instance: nothing in memory
    const later = google("Hill Hotel");
    expect((await placePhotos("property", hotelId, ENV, later as unknown as typeof fetch))?.photos).toHaveLength(2);
    const urls = later.mock.calls.map((c) => String(c[0]));
    expect(urls).toEqual(["https://places.example/v1/places/ChIJtest1"]);
    expect((later.mock.calls[0]![1] as RequestInit).headers).toMatchObject({ "X-Goog-FieldMask": "id,photos" });
  });

  it("finds the place again when Google no longer knows the id it has on file", async () => {
    await getDb().update(property).set({ googlePlaceId: "ChIJold" }).where(eq(property.id, hotelId));
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.endsWith("/places/ChIJold")) return new Response("", { status: 404 });
      return google("Hill Hotel")(u);
    });
    expect((await placePhotos("property", hotelId, ENV, fetchMock as unknown as typeof fetch))?.photos).toHaveLength(2);
    expect(fetchMock.mock.calls.map((c) => String(c[0]))).toEqual(["https://places.example/v1/places/ChIJold", "https://places.example/v1/places:searchText", "https://places.example/v1/places/ChIJtest1"]);
    const [hotel] = await getDb().select({ id: property.googlePlaceId }).from(property).where(eq(property.id, hotelId));
    expect(hotel!.id).toBe("ChIJtest1");
  });

  it("remembers an answer for a while instead of asking again, but not a failed lookup", async () => {
    const fetchMock = google("Hill Hotel");
    await placePhotos("property", hotelId, ENV, fetchMock as unknown as typeof fetch);
    const calls = fetchMock.mock.calls.length;
    await placePhotos("property", hotelId, ENV, fetchMock as unknown as typeof fetch);
    expect(fetchMock).toHaveBeenCalledTimes(calls);

    const failing = vi.fn(async () => {
      throw new Error("timeout");
    });
    expect(await placePhotos("attraction", templeId, ENV, failing as unknown as typeof fetch)).toBeNull();
    expect(await placePhotos("attraction", templeId, ENV, failing as unknown as typeof fetch)).toBeNull();
    expect(failing).toHaveBeenCalledTimes(2);
  });

  it("does not remember a trouble of Google's with a place whose id is on file", async () => {
    await getDb().update(property).set({ googlePlaceId: "ChIJtest1" }).where(eq(property.id, hotelId));
    expect(await placePhotos("property", hotelId, ENV, (async () => new Response("quota", { status: 429 })) as unknown as typeof fetch)).toBeNull();
    expect((await placePhotos("property", hotelId, ENV, google("Hill Hotel") as unknown as typeof fetch))?.photos).toHaveLength(2); // asked again, not stuck on the failure
  });

  it("is switched off by the setting, whatever the key, and back on again", async () => {
    const fetchMock = google("Hill Hotel");
    await saveSettings("admin", [{ key: "system.place_photos_enabled", value: false, version: 0 }]);
    expect(await activePlacesConfig(ENV)).toBeNull();
    expect(await placePhotos("property", hotelId, ENV, fetchMock as unknown as typeof fetch)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    await saveSettings("admin", [{ key: "system.place_photos_enabled", value: true, version: 1 }]);
    expect(await activePlacesConfig(ENV)).not.toBeNull();
    expect((await placePhotos("property", hotelId, ENV, fetchMock as unknown as typeof fetch))?.photos).toHaveLength(2);
    expect(await activePlacesConfig({})).toBeNull(); // no key: off however the setting stands
  });

  it("uses a key saved in Settings (encrypted), and a saved key wins over the environment", async () => {
    const env = { SETTINGS_ENCRYPTION_KEY: Buffer.alloc(32, 3).toString("base64"), GOOGLE_PLACES_API_KEY: "ENVKEY-ENVKEY-ENVKEY-0001" };
    expect((await activePlacesConfig(env))?.apiKey).toBe("ENVKEY-ENVKEY-ENVKEY-0001");
    await saveSettings("admin", [{ key: "google.places_api_key", value: "AIzaSySavedInSettings0000000000000", version: 0 }], env);
    expect((await activePlacesConfig(env))?.apiKey).toBe("AIzaSySavedInSettings0000000000000");
    expect((await activePlacesConfig({ SETTINGS_ENCRYPTION_KEY: env.SETTINGS_ENCRYPTION_KEY }))?.apiKey).toBe("AIzaSySavedInSettings0000000000000"); // no environment key needed
  });

  it("knows nothing about a hotel or attraction that does not exist", async () => {
    expect(await placePhotos("property", 999999, ENV, google("Hill Hotel") as unknown as typeof fetch)).toBeNull();
    expect(await placePhotos("property", 0, ENV, google("Hill Hotel") as unknown as typeof fetch)).toBeNull();
  });
});
