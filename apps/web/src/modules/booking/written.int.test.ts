import { beforeEach, describe, expect, it, vi } from "vitest";

const ai = vi.hoisted(() => ({ configured: true, reply: null as unknown, calls: [] as { system: string; user: string }[] }));
vi.mock("@/modules/ai/server", () => ({
  aiIsConfigured: async () => ai.configured,
  draftJson: async (input: { system: string; user: string }) => {
    ai.calls.push(input);
    return ai.reply;
  },
}));

import { eq } from "drizzle-orm";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { makeUser, resetDatabase } from "@/test/db";
import { isDomainError } from "@/modules/shared";
import { getDb } from "@/modules/shared/server";
import * as md from "@/modules/masterdata/server";
import { approveQuotation, getQuotation, submitForReview } from "@/modules/quotation/server";
import { assignResources, confirmReservation, convertToReservation, createClientLink, createWrittenDraft, discardWrittenDraft, getDocumentPdf, getWrittenState, issueWrittenItinerary, listDocuments, reissueDocuments, saveWrittenDraft, viewSharedItinerary, type GuestDetails } from "./server";
import { gatherContext } from "./documents";
import { reservation } from "./schema";
import { agentConfirmWithGuests } from "@/test/guests";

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
let fleet: { car1: number; driver1: number };

const guests: GuestDetails = {
  leadName: "John Smith",
  leadEmail: "john@example.test",
  leadPhone: "+44 20 7946 0000",
  requests: "A quiet room",
  guests: [{ name: "John Smith", nationality: "United Kingdom", kind: "ADULT" }, { name: "Jane Smith", nationality: "United Kingdom", kind: "ADULT" }],
};

beforeEach(async () => {
  await resetDatabase();
  ai.configured = true;
  ai.calls = [];
  ai.reply = { intro: "Welcome to Sri Lanka.", closing: "Safe travels.", days: [1, 2, 3, 4, 5].map((n) => ({ day: n, heading: `Heading ${n}`, summary: `Story of day ${n}.` })) };
  w = await buildWorld();
  manager = await makeUser("MANAGER");
  agent = await makeUser("AGENT");
  const db = getDb();
  const [car] = await db.insert(md.vehicle).values({ registrationNo: "CAR-1", typeId: w.car.id, seatingCapacity: 3 }).returning();
  const [driver] = await db.insert(md.driver).values({ name: "Nimal", phone: "+94 77 000 1111", role: "DRIVER" }).returning();
  fleet = { car1: car!.id, driver1: driver!.id };
});

async function booking(upTo: "finalized" | "confirmed" = "confirmed"): Promise<number> {
  const id = await completeDraft(w, agent.user, { markup: 10 });
  await submitForReview(agent.user, id);
  await approveQuotation(manager.user, id);
  await agentConfirmWithGuests(agent.user, id);
  if (upTo === "finalized") return id;
  await convertToReservation(manager.user, id, guests);
  await assignResources(manager.user, id, { vehicleId: fleet.car1, driverId: fleet.driver1 });
  await confirmReservation(manager.user, id);
  return id;
}

describe("the written itinerary (ADR 0017)", () => {
  it("ChatGPT writes a draft from the plan with no guest details; the Manager reads it before anything is issued", async () => {
    const id = await booking();
    await createWrittenDraft(manager.user, id, { kind: "AI" });
    expect(ai.calls).toHaveLength(1);
    const sent = `${ai.calls[0]!.system}\n${ai.calls[0]!.user}`;
    expect(sent).toContain("Day 1,");
    expect(sent).toContain("Hill Hotel");
    for (const private_ of ["Smith", "john@example.test", "+44 20", "quiet room", "Nimal"]) expect(sent).not.toContain(private_);
    const state = await getWrittenState(manager.user, id);
    expect(state).toMatchObject({ draftSource: "AI", issued: null, aiAvailable: true });
    expect(state.draft!.intro).toBe("Welcome to Sri Lanka.");
    expect(state.draft!.days.map((d) => [d.dayNumber, d.heading])).toEqual([[1, "Heading 1"], [2, "Heading 2"], [3, "Heading 3"], [4, "Heading 4"], [5, "Heading 5"]]);
    expect(state.days).toHaveLength(5);
    // not on the Itinerary yet
    const q = await getQuotation(agent.user, id);
    const [res] = await getDb().select().from(reservation).where(eq(reservation.quotationId, id));
    const ctx = await gatherContext(getDb(), res!.id, { reference: q.reference, plan: q.plan, priced: q.priced, startDate: "2027-01-10", endDate: "2027-01-14" }, new Date());
    expect(ctx.written).toBeNull();
  });

  it("a reply pasted from ChatGPT fills the draft; an unreadable one is refused next to the box", async () => {
    const id = await booking();
    const reply = 'Here you go:\n```json\n{"intro":"Hello.","closing":"Bye.","days":[{"day":1,"heading":"Arrival","summary":"You land."},{"day":3,"heading":"The hills","summary":"Cool air."}]}\n```';
    await createWrittenDraft(manager.user, id, { kind: "PASTE", reply });
    const state = await getWrittenState(manager.user, id);
    expect(state.draftSource).toBe("PASTED");
    expect(state.draft!.days.map((d) => [d.dayNumber, d.heading])).toEqual([[1, "Arrival"], [2, ""], [3, "The hills"], [4, ""], [5, ""]]); // a day the reply left out is blank
    expect((await fails(createWrittenDraft(manager.user, id, { kind: "PASTE", reply: "no json" }))).fieldErrors).toHaveProperty("reply");
  });

  it("a person can start from the plan and write it by hand", async () => {
    const id = await booking();
    await createWrittenDraft(manager.user, id, { kind: "PLAIN" });
    const state = await getWrittenState(manager.user, id);
    expect(state.draftSource).toBe("PLAIN");
    expect(state.draft!.days.every((d) => d.summary === "")).toBe(true);
    expect(state.draft!.days[0]!.heading).toBe(state.days[0]!.title);
  });

  it("issuing makes the next version of the Itinerary with the text; the client link shows it; a later re-issue keeps it", async () => {
    const id = await booking();
    const link = await createClientLink(agent.user, id);
    const before = await viewSharedItinerary(link.token, "1.2.3.4");
    expect(before).toMatchObject({ ok: true, written: null });

    await createWrittenDraft(manager.user, id, { kind: "AI" });
    const draft = (await getWrittenState(manager.user, id)).draft!;
    await saveWrittenDraft(manager.user, id, { ...draft, intro: "  Our own welcome.  ", days: draft.days.map((d) => (d.dayNumber === 2 ? { ...d, heading: "A day by the lake" } : d)) });
    expect((await getWrittenState(manager.user, id)).draft!.intro).toBe("Our own welcome.");

    await issueWrittenItinerary(manager.user, id);
    const state = await getWrittenState(manager.user, id);
    expect(state.draft).toEqual(state.issued); // the draft stays, so it can be edited and saved again (ADR 0075)
    expect(state.draftIsSaved).toBe(true);
    expect(state.issued!.intro).toBe("Our own welcome.");
    expect(state.issued!.days.find((d) => d.dayNumber === 2)!.heading).toBe("A day by the lake");

    const itinerary = (await listDocuments(manager.user, id)).find((d) => d.kind === "ITINERARY")!;
    expect(itinerary.latest).toMatchObject({ version: 2, note: "Written itinerary" });
    expect(itinerary.earlier.map((e) => e.version)).toEqual([1]);
    // only the Itinerary got a new version
    expect((await listDocuments(manager.user, id)).filter((d) => d.kind !== "ITINERARY").every((d) => d.latest.version === 1)).toBe(true);
    const pdf = await getDocumentPdf(manager.user, id, itinerary.latest.id);
    expect(pdf!.bytes.subarray(0, 5).toString()).toBe("%PDF-");

    const seen = await viewSharedItinerary(link.token, "1.2.3.4");
    expect(seen.ok && seen.written?.intro).toBe("Our own welcome.");

    // issuing all the documents again (a hotel changed) still carries the written itinerary
    await reissueDocuments(manager.user, id, "A hotel phone changed");
    const q = await getQuotation(agent.user, id);
    const [res] = await getDb().select().from(reservation).where(eq(reservation.quotationId, id));
    const ctx = await gatherContext(getDb(), res!.id, { reference: q.reference, plan: q.plan, priced: q.priced, startDate: "2027-01-10", endDate: "2027-01-14" }, new Date());
    expect(ctx.written!.closing).toBe("Safe travels.");
    expect((await listDocuments(manager.user, id)).find((d) => d.kind === "ITINERARY")!.latest.version).toBe(3);
  });

  it("only a Manager or Head Office, only for a confirmed booking, and never an empty draft", async () => {
    const id = await booking();
    expect((await fails(createWrittenDraft(agent.user, id, { kind: "PLAIN" }))).message).toContain("permission");
    expect((await fails(getWrittenState(agent.user, id))).message).toContain("permission");
    const early = await booking("finalized");
    expect((await fails(createWrittenDraft(manager.user, early, { kind: "PLAIN" }))).message).toContain("confirmed");
    expect((await fails(issueWrittenItinerary(manager.user, id))).message).toContain("no draft");
    await createWrittenDraft(manager.user, id, { kind: "PLAIN" });
    await saveWrittenDraft(manager.user, id, { intro: "", closing: "", days: [] });
    expect((await fails(issueWrittenItinerary(manager.user, id))).message).toContain("empty");
    await discardWrittenDraft(manager.user, id);
    expect((await getWrittenState(manager.user, id)).draft).toBeNull();
  });

  it("saving again after a change makes another version, and discarding the draft keeps what is saved (ADR 0075)", async () => {
    const id = await booking();
    await createWrittenDraft(manager.user, id, { kind: "AI" });
    const draft = (await getWrittenState(manager.user, id)).draft!;
    await saveWrittenDraft(manager.user, id, { ...draft, intro: "First." });
    await issueWrittenItinerary(manager.user, id);
    await saveWrittenDraft(manager.user, id, { ...draft, intro: "Second." });
    expect((await getWrittenState(manager.user, id)).draftIsSaved).toBe(false); // a change not yet in the PDF
    await issueWrittenItinerary(manager.user, id);
    const state = await getWrittenState(manager.user, id);
    expect(state.draftIsSaved).toBe(true);
    expect(state.issued!.intro).toBe("Second.");
    expect((await listDocuments(manager.user, id)).find((d) => d.kind === "ITINERARY")!.latest.version).toBe(3);
    await discardWrittenDraft(manager.user, id);
    const after = await getWrittenState(manager.user, id);
    expect(after.draft).toBeNull();
    expect(after.issued!.intro).toBe("Second.");
  });

  it("says so when OpenAI is not set up, and when its answer is not usable", async () => {
    const id = await booking();
    ai.configured = false;
    expect((await getWrittenState(manager.user, id)).aiAvailable).toBe(false);
    ai.reply = "nothing useful";
    expect((await fails(createWrittenDraft(manager.user, id, { kind: "AI" }))).message).toContain("expected form");
    expect((await getWrittenState(manager.user, id)).draft).toBeNull();
  });
});
