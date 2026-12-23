import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetDatabase } from "@/test/db";
import { saveSettings } from "@/modules/settings/server";
import { getDb } from "@/modules/shared/server";
import { destination } from "./schema";
import { activeRoutesConfig, forgetLiveDistanceLimits, liveDistance, verifyLiveDistance } from "./live-distance";

const ENV = { GOOGLE_ROUTES_API_KEY: "k", GOOGLE_ROUTES_BASE_URL: "https://routes.example" };
const answer = (meters = 116000, seconds = 10800) => new Response(JSON.stringify({ routes: [{ distanceMeters: meters, duration: `${seconds}s` }] }), { status: 200, headers: { "Content-Type": "application/json" } });

let kandy: number;
let galle: number;

beforeEach(async () => {
  await resetDatabase();
  forgetLiveDistanceLimits();
  const [a, b] = await getDb().insert(destination).values([{ name: "Kandy" }, { name: "Galle" }]).returning();
  kandy = a!.id;
  galle = b!.id;
});

describe("live distance between two destinations", () => {
  it("asks Google by the destinations' names and returns the figure without keeping it", async () => {
    const fetchMock = vi.fn(async () => answer());
    const r = await liveDistance(kandy, galle, "agent-1", ENV, fetchMock as unknown as typeof fetch);
    expect(r).toMatchObject({ ok: true, km: 116, minutes: 180, from: "Kandy", to: "Galle" });
    expect(r.ok && verifyLiveDistance(r.token, kandy, galle, 116, ENV)).toBe(true);
    expect(JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).origin.address).toBe("Kandy, Sri Lanka");
  });

  it("does nothing without a key, or when Head Office has switched it off", async () => {
    const fetchMock = vi.fn(async () => answer());
    expect(await liveDistance(kandy, galle, "agent-1", {}, fetchMock as unknown as typeof fetch)).toMatchObject({ ok: false, reason: "off" });
    await saveSettings("admin", [{ key: "system.live_distances_enabled", value: false, version: 0 }]);
    expect(await activeRoutesConfig(ENV)).toBeNull();
    expect(await liveDistance(kandy, galle, "agent-1", ENV, fetchMock as unknown as typeof fetch)).toMatchObject({ ok: false, reason: "off" });
    expect(fetchMock).not.toHaveBeenCalled();
    await saveSettings("admin", [{ key: "system.live_distances_enabled", value: true, version: 1 }]);
    expect(await liveDistance(kandy, galle, "agent-1", ENV, fetchMock as unknown as typeof fetch)).toMatchObject({ ok: true });
  });

  it("refuses the same place twice, and places that do not exist, without asking Google", async () => {
    const fetchMock = vi.fn(async () => answer());
    expect(await liveDistance(kandy, kandy, "a", ENV, fetchMock as unknown as typeof fetch)).toMatchObject({ ok: false, reason: "unknown_place" });
    expect(await liveDistance(kandy, 999999, "a", ENV, fetchMock as unknown as typeof fetch)).toMatchObject({ ok: false, reason: "unknown_place" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("limits how often one person can ask, and counts each person separately", async () => {
    const fetchMock = vi.fn(async () => answer());
    for (let i = 0; i < 30; i++) expect(await liveDistance(kandy, galle, "busy", ENV, fetchMock as unknown as typeof fetch)).toMatchObject({ ok: true });
    expect(await liveDistance(kandy, galle, "busy", ENV, fetchMock as unknown as typeof fetch)).toMatchObject({ ok: false, reason: "limit" });
    expect(fetchMock).toHaveBeenCalledTimes(30);
    expect(await liveDistance(kandy, galle, "someone-else", ENV, fetchMock as unknown as typeof fetch)).toMatchObject({ ok: true });
  });

  it("says so when Google has no route or cannot be reached", async () => {
    expect(await liveDistance(kandy, galle, "a", ENV, (async () => new Response("{}", { status: 404 })) as typeof fetch)).toMatchObject({ ok: false, reason: "not_found" });
    expect(await liveDistance(kandy, galle, "a", ENV, (async () => new Response("{}", { status: 503 })) as typeof fetch)).toMatchObject({ ok: false, reason: "unavailable" });
  });
});
