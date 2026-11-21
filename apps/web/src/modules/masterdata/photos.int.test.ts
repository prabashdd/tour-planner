import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetDatabase } from "@/test/db";
import { saveSettings } from "@/modules/settings/server";
import { getDb } from "@/modules/shared/server";
import { attraction, destination, property } from "./schema";
import { activePlacesConfig, forgetPlacePhotos, placePhotos } from "./photos";

const ENV = { GOOGLE_PLACES_API_KEY: "k", GOOGLE_PLACES_BASE_URL: "https://places.example" };

const found = (title: string, photos = 2) =>
  new Response(JSON.stringify({ places: [{ displayName: { text: title }, photos: Array.from({ length: photos }, (_, i) => ({ name: `places/p/photos/n${i}`, widthPx: 100, heightPx: 80 })) }] }), { status: 200, headers: { "Content-Type": "application/json" } });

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
  it("asks Google for the name with its destination, and shows nothing when no key is set", async () => {
    const fetchMock = vi.fn(async () => found("Hill Hotel Kandy"));
    expect(await placePhotos("property", hotelId, {}, fetchMock as unknown as typeof fetch)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();

    const photos = await placePhotos("property", hotelId, ENV, fetchMock as unknown as typeof fetch);
    expect(photos?.photos).toHaveLength(2);
    expect(JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).textQuery).toBe("Hill Hotel, Kandy, Sri Lanka");
    const temple = await placePhotos("attraction", templeId, ENV, (async () => found("Sri Dalada Maligawa", 3)) as typeof fetch);
    expect(temple).toBeNull(); // Google found a place that shares no word with the name asked for
  });

  it("remembers an answer for a while instead of asking again, but not a failed lookup", async () => {
    const fetchMock = vi.fn(async () => found("Hill Hotel"));
    await placePhotos("property", hotelId, ENV, fetchMock as unknown as typeof fetch);
    await placePhotos("property", hotelId, ENV, fetchMock as unknown as typeof fetch);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const failing = vi.fn(async () => {
      throw new Error("timeout");
    });
    expect(await placePhotos("attraction", templeId, ENV, failing as unknown as typeof fetch)).toBeNull();
    expect(await placePhotos("attraction", templeId, ENV, failing as unknown as typeof fetch)).toBeNull();
    expect(failing).toHaveBeenCalledTimes(2);
  });

  it("is switched off by the setting, whatever the key, and back on again", async () => {
    const fetchMock = vi.fn(async () => found("Hill Hotel"));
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
    expect(await placePhotos("property", 999999, ENV, (async () => found("Hill Hotel")) as typeof fetch)).toBeNull();
    expect(await placePhotos("property", 0, ENV, (async () => found("Hill Hotel")) as typeof fetch)).toBeNull();
  });
});
