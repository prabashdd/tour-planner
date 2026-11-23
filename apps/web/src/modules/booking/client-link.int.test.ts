import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { makeUser, resetDatabase } from "@/test/db";
import { isDomainError } from "@/modules/shared";
import { getDb } from "@/modules/shared/server";
import { cancelQuotation, createQuotation, finalizeQuotation } from "@/modules/quotation/server";
import { createClientLink, listClientLinks, revokeClientLink, viewSharedItinerary } from "./server";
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
