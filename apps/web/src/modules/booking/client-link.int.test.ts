import { eq } from "drizzle-orm";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { makeUser, resetDatabase } from "@/test/db";
import { isDomainError } from "@/modules/shared";
import { getDb } from "@/modules/shared/server";
import { cancelQuotation, createQuotation, finalizeQuotation } from "@/modules/quotation/server";
import * as md from "@/modules/masterdata/server";
import { clientHotelPhoto, createClientLink, listClientLinks, revokeClientLink, viewSharedItinerary } from "./server";
import { clientLink } from "./schema";

async function fails(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (isDomainError(error)) return error;
    throw error;
  }
  throw new Error("expected the call to fail");
}

let w: World;
let manager: Awaited<ReturnType<typeof makeUser>>;
let agent: Awaited<ReturnType<typeof makeUser>>;
let otherAgent: Awaited<ReturnType<typeof makeUser>>;
let admin: Awaited<ReturnType<typeof makeUser>>;

beforeEach(async () => {
  await resetDatabase();
  w = await buildWorld();
  manager = await makeUser("MANAGER");
  agent = await makeUser("AGENT", { managerId: manager.id });
  otherAgent = await makeUser("AGENT");
  admin = await makeUser("ADMIN");
});

async function finalized() {
  const id = await completeDraft(w, agent.user, { markup: 10 });
  await finalizeQuotation(agent.user, id);
  return id;
}

describe("the client's itinerary link (FR-14.1)", () => {
  it("opens the itinerary with no login, and shows no prices", async () => {
    const id = await finalized();
    const link = await createClientLink(agent.user, id);
    expect(link.token).toMatch(/^[A-Za-z0-9_-]{32}$/);

    const seen = await viewSharedItinerary(link.token, "1.2.3.4");
    expect(seen.ok).toBe(true);
    if (!seen.ok) return;
    expect(seen.itinerary).toMatchObject({ clientName: "Mr and Mrs Smith", startDate: "2027-01-10", endDate: "2027-01-14", guests: "2 adults" });
    expect(seen.itinerary.days.length).toBeGreaterThan(0);
    expect(seen.itinerary.hotels.map((h) => h.property)).toEqual(["Hill Hotel", "Rock Hotel"]);
    const text = JSON.stringify(seen.itinerary);
    expect(text).not.toMatch(/sellCents|costCents|markup|totalCents|unitCents|\$\d/);
    // nothing meant for the planner: timing warnings and "may not fit" flags
    expect(seen.itinerary.days.every((d) => d.warnings.length === 0 && d.timeline.every((t) => !("flag" in t)))).toBe(true);
  });

  it("counts the views for the Agent", async () => {
    const id = await finalized();
    const link = await createClientLink(agent.user, id);
    await viewSharedItinerary(link.token, "1.2.3.4");
    await viewSharedItinerary(link.token, "1.2.3.4");
    const [shown] = await listClientLinks(agent.user, id);
    expect(shown).toMatchObject({ id: link.id, views: 2 });
    expect(shown!.lastViewedAt).not.toBeNull();
  });

  it("an unknown, malformed or switched-off token all answer the same", async () => {
    const id = await finalized();
    const link = await createClientLink(agent.user, id);
    expect(await viewSharedItinerary("A".repeat(32), "1.2.3.4")).toEqual({ ok: false, reason: "invalid" });
    expect(await viewSharedItinerary("short", "1.2.3.4")).toEqual({ ok: false, reason: "invalid" });
    expect(await viewSharedItinerary(`${link.token}x`, "1.2.3.4")).toEqual({ ok: false, reason: "invalid" });
    await revokeClientLink(agent.user, id, link.id);
    expect(await viewSharedItinerary(link.token, "1.2.3.4")).toEqual({ ok: false, reason: "invalid" });
    expect(await listClientLinks(agent.user, id)).toEqual([]);
    expect((await fails(revokeClientLink(agent.user, id, link.id))).code).toBe("not_found"); // already off
  });

  it("only a Finalized quotation can be shared, only by its owner or Head Office", async () => {
    const { id: draft } = await createQuotation(agent.user);
    expect((await fails(createClientLink(agent.user, draft))).code).toBe("state");
    const id = await finalized();
    expect((await fails(createClientLink(otherAgent.user, id))).code).toBe("not_found");
    expect((await fails(createClientLink(manager.user, id))).code).toBe("forbidden");
    expect(await listClientLinks(manager.user, id)).toEqual([]); // the team's Manager can see the quotation but not the links
    expect((await createClientLink(admin.user, id)).token).toHaveLength(32);
  });

  it("stops working when the quotation is cancelled", async () => {
    const id = await finalized();
    const link = await createClientLink(agent.user, id);
    await cancelQuotation(agent.user, id, "No longer wanted");
    expect(await viewSharedItinerary(link.token, "1.2.3.4")).toEqual({ ok: false, reason: "invalid" });
    await revokeClientLink(agent.user, id, link.id); // and can still be switched off
    expect(await getDb().select().from(clientLink).where(eq(clientLink.id, link.id))).toMatchObject([{ revokedAt: expect.any(Date) }]);
  });

  it("limits how fast one address can ask", async () => {
    const id = await finalized();
    const link = await createClientLink(agent.user, id);
    for (let i = 0; i < 60; i++) expect((await viewSharedItinerary(link.token, "9.9.9.9")).ok).toBe(true);
    expect(await viewSharedItinerary(link.token, "9.9.9.9")).toEqual({ ok: false, reason: "limited" });
    expect((await viewSharedItinerary(link.token, "8.8.8.8")).ok).toBe(true); // another address is not affected
  });
});

describe("hotel photos on the client link (ADR 0018)", () => {
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  const searchHit = () => json({ places: [{ id: "ChIJhill", displayName: { text: "Hill Hotel Kandy" } }] });
  const details = () => json({ id: "ChIJhill", photos: [0, 1].map((i) => ({ name: `places/ChIJhill/photos/n${i}`, widthPx: 100, heightPx: 80, authorAttributions: [{ displayName: "A. Photographer" }] })) });
  const jpeg = () => sharp({ create: { width: 40, height: 30, channels: 3, background: "#336699" } }).jpeg().toBuffer();

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  function google() {
    vi.stubEnv("GOOGLE_PLACES_API_KEY", "k");
    vi.stubEnv("GOOGLE_PLACES_BASE_URL", "https://places.example");
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.endsWith(":searchText")) return searchHit();
      if (u.includes("/media")) return new Response(new Uint8Array(await jpeg()), { status: 200, headers: { "Content-Type": "image/jpeg" } });
      return details();
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it("uses Google's photos, credited, when the hotel has none of its own, and never saves them", async () => {
    const mock = google();
    const hill = w.rooms["Hill Hotel"]!.propertyId;
    const id = await finalized();
    const link = await createClientLink(agent.user, id);
    const seen = await viewSharedItinerary(link.token, "1.2.3.4");
    if (!seen.ok) throw new Error("not ok");
    expect(seen.photos).toEqual([{ propertyId: hill, source: "GOOGLE", photos: [{ author: "A. Photographer" }, { author: "A. Photographer" }] }]);
    const photo = await clientHotelPhoto(link.token, "1.2.3.4", hill, 0);
    expect(photo?.contentType).toBe("image/jpeg");
    expect(mock.mock.calls.some((c) => String(c[0]).includes("/media?"))).toBe(true);
    expect(await clientHotelPhoto(link.token, "1.2.3.4", hill, 5)).toBeNull(); // only the pictures that were offered
  });

  it("prefers Head Office's own photos, which need no Google at all", async () => {
    const mock = google();
    const hill = w.rooms["Hill Hotel"]!.propertyId;
    await md.addPropertyPhoto(admin.id, hill, await jpeg(), "Pool");
    const id = await finalized();
    const link = await createClientLink(agent.user, id);
    const seen = await viewSharedItinerary(link.token, "1.2.3.4");
    if (!seen.ok) throw new Error("not ok");
    expect(seen.photos).toEqual([{ propertyId: hill, source: "OWN", photos: [{ author: null }] }, ...seen.photos.filter((p) => p.propertyId !== hill)]);
    expect((await clientHotelPhoto(link.token, "1.2.3.4", hill, 0))?.contentType).toBe("image/jpeg");
    expect(mock.mock.calls.some((c) => String(c[0]).includes("/media?") && String(c[0]).includes("Hill"))).toBe(false);
  });

  it("answers only for a hotel on the booking, a live link and a real token", async () => {
    google();
    const hill = w.rooms["Hill Hotel"]!.propertyId;
    const id = await finalized();
    const link = await createClientLink(agent.user, id);
    expect(await clientHotelPhoto(link.token, "1.2.3.4", hill + 9999, 0)).toBeNull(); // not a hotel of this booking
    expect(await clientHotelPhoto("not-a-token", "1.2.3.4", hill, 0)).toBeNull();
    await revokeClientLink(agent.user, id, link.id);
    expect(await clientHotelPhoto(link.token, "1.2.3.4", hill, 0)).toBeNull();
  });

  it("shows the itinerary with no photos when Google is not set up", async () => {
    vi.stubEnv("GOOGLE_PLACES_API_KEY", "");
    const id = await finalized();
    const link = await createClientLink(agent.user, id);
    const seen = await viewSharedItinerary(link.token, "1.2.3.4");
    expect(seen.ok && seen.photos).toEqual([]);
  });
});
