import { describe, expect, it, vi } from "vitest";
import { askRoutes, parseRoute, placeQuery, routesConfig, signLiveDistance, verifyLiveDistance } from "./live-distance";

const CONFIG = { apiKey: "test-key", baseUrl: "https://routes.example" };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("live distances are off unless a key is set", () => {
  it("reads the key and an optional base address", () => {
    expect(routesConfig({})).toBeNull();
    expect(routesConfig({ GOOGLE_ROUTES_API_KEY: " " })).toBeNull();
    expect(routesConfig({ GOOGLE_ROUTES_API_KEY: "k" })).toEqual({ apiKey: "k", baseUrl: "https://routes.googleapis.com" });
    expect(routesConfig({ GOOGLE_ROUTES_API_KEY: "k", GOOGLE_ROUTES_BASE_URL: "http://localhost:4011/" })?.baseUrl).toBe("http://localhost:4011");
  });
});

describe("reading Google's answer", () => {
  it("turns metres into kilometres to one decimal and seconds into minutes", () => {
    expect(parseRoute({ routes: [{ distanceMeters: 118412, duration: "9150s" }] })).toEqual({ km: 118.4, minutes: 153 });
    expect(parseRoute({ routes: [{ distanceMeters: 950 }] })).toEqual({ km: 1, minutes: null });
  });
  it("gives nothing for an empty or odd answer", () => {
    for (const bad of [{}, { routes: [] }, { routes: [{}] }, { routes: [{ distanceMeters: "far" }] }, null]) expect(parseRoute(bad)).toBeNull();
  });
  it("names places so that Google reads them as Sri Lankan, and the airport by its full name", () => {
    expect(placeQuery("Kandy")).toBe("Kandy, Sri Lanka");
    expect(placeQuery(" Airport ")).toContain("Bandaranaike International Airport");
    expect(placeQuery("BIA (Bandaranaike International Airport)")).toBe("Bandaranaike International Airport, Katunayake, Sri Lanka");
  });
});

describe("asking Google", () => {
  it("sends the places, a driving route and the key in a header, asking for only the distance and time", async () => {
    const fetchMock = vi.fn(async () => reply({ routes: [{ distanceMeters: 116000, duration: "10800s" }] }));
    expect(await askRoutes("Kandy", "Galle", CONFIG, fetchMock as unknown as typeof fetch)).toEqual({ km: 116, minutes: 180 });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://routes.example/directions/v2:computeRoutes");
    const headers = init.headers as Record<string, string>;
    expect(headers["X-Goog-Api-Key"]).toBe("test-key");
    expect(headers["X-Goog-FieldMask"]).toBe("routes.distanceMeters,routes.duration");
    expect(JSON.parse(init.body as string)).toMatchObject({ origin: { address: "Kandy, Sri Lanka" }, destination: { address: "Galle, Sri Lanka" }, travelMode: "DRIVE", regionCode: "LK" });
  });
  it("tells a place with no route from Google being unavailable", async () => {
    expect(await askRoutes("A", "B", CONFIG, (async () => reply({ error: "none" }, 404)) as typeof fetch)).toBeNull();
    expect(await askRoutes("A", "B", CONFIG, (async () => reply({}, 200)) as typeof fetch)).toBeNull();
    expect(await askRoutes("A", "B", CONFIG, (async () => reply({}, 429)) as typeof fetch)).toBe("unavailable");
    expect(await askRoutes("A", "B", CONFIG, (async () => reply({}, 403)) as typeof fetch)).toBe("unavailable");
    expect(
      await askRoutes("A", "B", CONFIG, (async () => {
        throw new Error("timeout");
      }) as typeof fetch),
    ).toBe("unavailable");
  });
});

describe("the receipt for a live distance", () => {
  const ENV = { SETTINGS_ENCRYPTION_KEY: "test-key" };
  it("is good for exactly the drive and figure Google gave", () => {
    const token = signLiveDistance(3, 9, 116.4, ENV);
    expect(verifyLiveDistance(token, 3, 9, 116.4, ENV)).toBe(true);
    expect(verifyLiveDistance(token, 3, 9, 100, ENV)).toBe(false);
    expect(verifyLiveDistance(token, 9, 3, 116.4, ENV)).toBe(false);
    expect(verifyLiveDistance("1.abc", 3, 9, 116.4, ENV)).toBe(false);
    expect(verifyLiveDistance("", 3, 9, 116.4, ENV)).toBe(false);
  });
  it("is not good under another server key, and runs out after a day", () => {
    const now = Date.now();
    const token = signLiveDistance(3, 9, 50, ENV, now);
    expect(verifyLiveDistance(token, 3, 9, 50, { SETTINGS_ENCRYPTION_KEY: "other" }, now)).toBe(false);
    expect(verifyLiveDistance(token, 3, 9, 50, ENV, now + 23 * 3600_000)).toBe(true);
    expect(verifyLiveDistance(token, 3, 9, 50, ENV, now + 25 * 3600_000)).toBe(false);
  });
});
