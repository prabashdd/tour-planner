import { eq } from "drizzle-orm";
import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { makeUser, resetDatabase } from "@/test/db";
import * as md from "@/modules/masterdata/server";
import { isDomainError } from "@/modules/shared";
import { getDb } from "@/modules/shared/server";
import { approveQuotation, cancelQuotation, createQuotation, quotation, submitForReview } from "@/modules/quotation/server";
import { clientPicture, createClientLink, listClientLinks, revokeClientLink, viewSharedItinerary } from "./server";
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
  agent = await makeUser("AGENT");
  otherAgent = await makeUser("AGENT");
  admin = await makeUser("ADMIN");
});

/** Approved by the Manager (Finalized). */
async function approved() {
  const id = await completeDraft(w, agent.user, { markup: 10 });
  await submitForReview(agent.user, id);
  await approveQuotation(manager.user, id);
  return id;
}

/** The tour confirmed by the Manager: an Agent may share the itinerary from here (ADR 0073). */
async function finalized() {
  const id = await approved();
  await getDb().update(quotation).set({ status: "CONFIRMED" }).where(eq(quotation.id, id));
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

  it("an Agent cannot share the itinerary before the Manager has confirmed the tour (ADR 0073)", async () => {
    const id = await approved();
    expect((await fails(createClientLink(agent.user, id))).code).toBe("state");
    await createClientLink(manager.user, id); // the Manager still can
    expect(await listClientLinks(agent.user, id)).toEqual([]);
    expect(await listClientLinks(manager.user, id)).toHaveLength(1);
    await getDb().update(quotation).set({ status: "CONFIRMED" }).where(eq(quotation.id, id));
    await createClientLink(agent.user, id);
    expect(await listClientLinks(agent.user, id)).toHaveLength(2);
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

  it("only an H/O confirmed (or later) quotation can be shared: by its Agent, the team's Manager or Head Office (ADR 0027)", async () => {
    const { id: draft } = await createQuotation(agent.user);
    expect((await fails(createClientLink(agent.user, draft))).code).toBe("state");
    const id = await finalized();
    expect((await fails(createClientLink(otherAgent.user, id))).code).toBe("not_found");
    expect((await createClientLink(manager.user, id)).token).toHaveLength(32); // the Manager who runs the booking may
    expect((await listClientLinks(manager.user, id)).length).toBe(1);
    expect((await listClientLinks(agent.user, id)).length).toBe(1); // and the owner sees the same link
    expect((await createClientLink(admin.user, id)).token).toHaveLength(32);
  });

  it("stops working when the quotation is cancelled", async () => {
    const id = await approved();
    const link = await createClientLink(manager.user, id);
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

describe("uploaded pictures on the client link (ADR 0025)", () => {
  const jpeg = () => sharp({ create: { width: 800, height: 500, channels: 3, background: "#336699" } }).jpeg().toBuffer();

  it("shows the pictures Head Office uploaded for the trip's places and vehicle, and nothing when there are none", async () => {
    const id = await finalized();
    const link = await createClientLink(agent.user, id);
    const none = await viewSharedItinerary(link.token, "1.2.3.4");
    expect(none.ok && none.pictures).toEqual({ days: {}, vehicle: null });

    await md.addImage(admin.id, "destination", w.kandy.id, await jpeg(), "The lake");
    await md.addImage(admin.id, "attraction", w.temple.id, await jpeg(), "");
    await md.addImage(admin.id, "vehicle_type", w.car.id, await jpeg(), "");
    const seen = await viewSharedItinerary(link.token, "1.2.3.4");
    if (!seen.ok) throw new Error("not ok");
    const labels = Object.values(seen.pictures.days).flat().map((p) => p.label);
    expect(labels).toEqual(["Kandy", "Temple of the Tooth"]); // the destination once, on its first day, then the attraction
    expect(seen.pictures.vehicle?.label).toBe("Car");
    expect(JSON.stringify(seen.itinerary)).not.toMatch(/sellCents|costCents|markup/); // still no prices
  });

  it("serves only a picture the trip shows, to a live link", async () => {
    const id = await finalized();
    const link = await createClientLink(agent.user, id);
    const [galle] = await getDb().insert(md.destination).values({ name: "Galle" }).returning();
    const own = await md.addImage(admin.id, "destination", w.kandy.id, await jpeg(), "");
    const stranger = await md.addImage(admin.id, "destination", galle!.id, await jpeg(), ""); // not on this trip

    const shown = await clientPicture(link.token, "1.2.3.4", own.id, "full");
    expect(shown?.contentType).toBe("image/jpeg");
    expect((await sharp(shown!.bytes).metadata()).format).toBe("jpeg");
    expect((await sharp((await clientPicture(link.token, "1.2.3.4", own.id, "thumb"))!.bytes).metadata()).width).toBe(360);
    expect(await clientPicture(link.token, "1.2.3.4", stranger.id, "full")).toBeNull();
    expect(await clientPicture("not-a-token", "1.2.3.4", own.id, "full")).toBeNull();
    await revokeClientLink(agent.user, id, link.id);
    expect(await clientPicture(link.token, "1.2.3.4", own.id, "full")).toBeNull();
  });
});
