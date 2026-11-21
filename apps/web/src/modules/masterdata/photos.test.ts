import { describe, expect, it, vi } from "vitest";
import { fetchPlacePhoto, looksLikeSame, PHOTO_NAME, placesConfig, searchPlacePhotos } from "./photos";

const CONFIG = { apiKey: "test-key", baseUrl: "https://places.example" };

const reply = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" }, ...init });

describe("photos are off unless a key is set", () => {
  it("reads the key and an optional base address", () => {
    expect(placesConfig({})).toBeNull();
    expect(placesConfig({ GOOGLE_PLACES_API_KEY: "  " })).toBeNull();
    expect(placesConfig({ GOOGLE_PLACES_API_KEY: "k" })).toEqual({ apiKey: "k", baseUrl: "https://places.googleapis.com" });
    expect(placesConfig({ GOOGLE_PLACES_API_KEY: "k", GOOGLE_PLACES_BASE_URL: "http://localhost:4010/" })?.baseUrl).toBe("http://localhost:4010");
  });
});

describe("is it the place we asked about", () => {
  it("needs a distinctive word in common, ignoring words like hotel and resort", () => {
    expect(looksLikeSame("Heritance Kandalama", "Heritance Kandalama Hotel")).toBe(true);
    expect(looksLikeSame("Demo Bentota River Resort", "Bentota River Resort")).toBe(true);
    expect(looksLikeSame("Cinnamon Lodge Habarana", "Mahaweli Reach Hotel")).toBe(false);
    expect(looksLikeSame("Hotel Resort", "Anything")).toBe(true); // nothing distinctive to compare
  });
});

describe("looking a place up", () => {
  const place = (extra: object = {}) => ({
    places: [
      {
        displayName: { text: "Heritance Kandalama" },
        photos: [
          { name: "places/ChIJabc_1/photos/AUc7-xyz", widthPx: 4000, heightPx: 3000, authorAttributions: [{ displayName: "A. Silva" }] },
          { name: "places/ChIJabc_1/photos/second", widthPx: 1000, heightPx: 800 },
          { name: "not a photo name; ../../etc", widthPx: 1, heightPx: 1 },
        ],
        ...extra,
      },
    ],
  });

  it("asks Google by name and area with the key in a header, and keeps only well-formed photo references", async () => {
    const fetchMock = vi.fn(async () => reply(place()));
    const found = await searchPlacePhotos({ name: "Heritance Kandalama", area: "Dambulla" }, CONFIG, fetchMock as unknown as typeof fetch);
    expect(found).toEqual({
      place: "Heritance Kandalama",
      photos: [
        { name: "places/ChIJabc_1/photos/AUc7-xyz", widthPx: 4000, heightPx: 3000, author: "A. Silva" },
        { name: "places/ChIJabc_1/photos/second", widthPx: 1000, heightPx: 800, author: null },
      ],
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://places.example/v1/places:searchText");
    expect((init.headers as Record<string, string>)["X-Goog-Api-Key"]).toBe("test-key");
    expect(JSON.parse(init.body as string)).toMatchObject({ textQuery: "Heritance Kandalama, Dambulla, Sri Lanka", regionCode: "LK" });
  });

  it("gives nothing for a place with no photos, a different place, or an error", async () => {
    expect(await searchPlacePhotos({ name: "Heritance Kandalama", area: "Dambulla" }, CONFIG, (async () => reply({ places: [{ displayName: { text: "Heritance Kandalama" }, photos: [] }] })) as typeof fetch)).toBeNull();
    expect(await searchPlacePhotos({ name: "Heritance Kandalama", area: "Dambulla" }, CONFIG, (async () => reply({ places: [{ displayName: { text: "Random Guest House" }, photos: [{ name: "places/x/photos/y" }] }] })) as typeof fetch)).toBeNull();
    expect(await searchPlacePhotos({ name: "Heritance Kandalama", area: "Dambulla" }, CONFIG, (async () => new Response("quota", { status: 429 })) as typeof fetch)).toBeNull();
    expect(await searchPlacePhotos({ name: "Heritance Kandalama", area: "Dambulla" }, CONFIG, (async () => reply({})) as typeof fetch)).toBeNull();
  });

  it("recognises a photo reference and nothing else", () => {
    expect(PHOTO_NAME.test("places/ChIJabc_1/photos/AUc7-xyz")).toBe(true);
    for (const bad of ["", "places/a/photos/", "places/a/b/photos/c", "https://evil.example/x", "places/a/photos/b?key=1", "../places/a/photos/b"]) expect(PHOTO_NAME.test(bad)).toBe(false);
  });
});

describe("fetching one picture", () => {
  it("passes an image through and refuses anything that is not a photo reference or not an image", async () => {
    const png = new Uint8Array([137, 80, 78, 71]);
    const ok = vi.fn(async () => new Response(png, { status: 200, headers: { "Content-Type": "image/jpeg" } }));
    const photo = await fetchPlacePhoto("places/a/photos/b", 5000, CONFIG, ok as unknown as typeof fetch);
    expect(photo?.contentType).toBe("image/jpeg");
    expect(photo?.bytes.byteLength).toBe(4);
    expect((ok.mock.calls[0] as unknown as [string])[0]).toBe("https://places.example/v1/places/a/photos/b/media?maxWidthPx=1600"); // capped
    const never = vi.fn();
    expect(await fetchPlacePhoto("https://evil.example/x", 800, CONFIG, never as unknown as typeof fetch)).toBeNull();
    expect(never).not.toHaveBeenCalled();
    expect(await fetchPlacePhoto("places/a/photos/b", 800, CONFIG, (async () => new Response("<html>", { status: 200, headers: { "Content-Type": "text/html" } })) as typeof fetch)).toBeNull();
    expect(await fetchPlacePhoto("places/a/photos/b", 800, CONFIG, (async () => new Response("nope", { status: 403 })) as typeof fetch)).toBeNull();
  });
});
