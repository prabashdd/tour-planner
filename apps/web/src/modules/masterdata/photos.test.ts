import { describe, expect, it, vi } from "vitest";
import { fetchPlacePhoto, findPlaceId, looksLikeSame, PHOTO_NAME, placeDetailsPhotos, placesConfig } from "./photos";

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

describe("finding a place, once", () => {
  const asked = { name: "Heritance Kandalama", area: "Dambulla" };

  it("asks Google by name and area for the id and name only, and returns the id of a place that looks right", async () => {
    const fetchMock = vi.fn(async () => reply({ places: [{ id: "ChIJabc_1-x", displayName: { text: "Heritance Kandalama" } }] }));
    expect(await findPlaceId(asked, CONFIG, fetchMock as unknown as typeof fetch)).toBe("ChIJabc_1-x");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://places.example/v1/places:searchText");
    const headers = init.headers as Record<string, string>;
    expect(headers["X-Goog-Api-Key"]).toBe("test-key");
    expect(headers["X-Goog-FieldMask"]).toBe("places.id,places.displayName"); // no photos here: the list of photos is a separate, free request
    expect(JSON.parse(init.body as string)).toMatchObject({ textQuery: "Heritance Kandalama, Dambulla, Sri Lanka", regionCode: "LK" });
  });

  it("gives nothing for a different place, an odd id, an error or no result", async () => {
    expect(await findPlaceId(asked, CONFIG, (async () => reply({ places: [{ id: "ChIJx", displayName: { text: "Random Guest House" } }] })) as typeof fetch)).toBeNull();
    expect(await findPlaceId(asked, CONFIG, (async () => reply({ places: [{ id: "../etc", displayName: { text: "Heritance Kandalama" } }] })) as typeof fetch)).toBeNull();
    expect(await findPlaceId(asked, CONFIG, (async () => new Response("quota", { status: 429 })) as typeof fetch)).toBeNull();
    expect(await findPlaceId(asked, CONFIG, (async () => reply({})) as typeof fetch)).toBeNull();
  });
});

describe("listing the photos of a place we know the id of", () => {
  const details = {
    id: "ChIJabc_1",
    photos: [
      { name: "places/ChIJabc_1/photos/AUc7-xyz", widthPx: 4000, heightPx: 3000, authorAttributions: [{ displayName: "A. Silva" }] },
      { name: "places/ChIJabc_1/photos/second", widthPx: 1000, heightPx: 800 },
      { name: "not a photo name; ../../etc", widthPx: 1, heightPx: 1 },
    ],
  };

  it("asks for the id and photo fields only (Google's free request) and keeps only well-formed photo references", async () => {
    const fetchMock = vi.fn(async () => reply(details));
    const photos = await placeDetailsPhotos("ChIJabc_1", CONFIG, fetchMock as unknown as typeof fetch);
    expect(photos).toEqual([
      { name: "places/ChIJabc_1/photos/AUc7-xyz", widthPx: 4000, heightPx: 3000, author: "A. Silva" },
      { name: "places/ChIJabc_1/photos/second", widthPx: 1000, heightPx: 800, author: null },
    ]);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://places.example/v1/places/ChIJabc_1");
    expect((init.headers as Record<string, string>)["X-Goog-FieldMask"]).toBe("id,photos");
  });

  it("says 'gone' when Google no longer knows the id, null on any other trouble, and refuses an odd id without asking", async () => {
    expect(await placeDetailsPhotos("ChIJold", CONFIG, (async () => new Response("", { status: 404 })) as typeof fetch)).toBe("gone");
    expect(await placeDetailsPhotos("ChIJabc", CONFIG, (async () => new Response("quota", { status: 429 })) as typeof fetch)).toBeNull();
    expect(await placeDetailsPhotos("ChIJabc", CONFIG, (async () => reply({ id: "ChIJabc" })) as typeof fetch)).toEqual([]);
    const never = vi.fn();
    expect(await placeDetailsPhotos("../../x", CONFIG, never as unknown as typeof fetch)).toBe("gone");
    expect(never).not.toHaveBeenCalled();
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
