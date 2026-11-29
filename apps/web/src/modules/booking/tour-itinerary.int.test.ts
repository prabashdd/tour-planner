import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { makeUser, resetDatabase } from "@/test/db";
import { isDomainError } from "@/modules/shared";
import { getDb } from "@/modules/shared/server";
import { getCityTours, saveCityTour } from "@/modules/citytour/server";
import * as md from "@/modules/masterdata/server";
import { addCityTour, approveQuotation, getItineraryForClient, getQuotation, setCityTourTexts, submitForReview } from "@/modules/quotation/server";
import { assignResources, confirmReservation, convertToReservation, getDocumentPdf, getItineraryPrompt, listDocuments, type GuestDetails } from "./server";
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
let tour: { id: number; stops: Record<string, number> };

const ACTOR = "11111111-1111-1111-1111-111111111111";
const guests: GuestDetails = {
  leadName: "John Smith",
  leadEmail: "john@example.test",
  leadPhone: "+44 20 7946 0000",
  requests: "A quiet room",
  guests: [{ name: "John Smith", nationality: "United Kingdom", kind: "ADULT" }, { name: "Jane Smith", nationality: "United Kingdom", kind: "ADULT" }],
};

beforeEach(async () => {
  await resetDatabase();
  w = await buildWorld();
  manager = await makeUser("MANAGER");
  agent = await makeUser("AGENT");
  const db = getDb();
  const [car] = await db.insert(md.vehicle).values({ registrationNo: "CAR-1", typeId: w.car.id, seatingCapacity: 3 }).returning();
  const [driver] = await db.insert(md.driver).values({ name: "Nimal", phone: "+94 77 000 1111", role: "DRIVER" }).returning();
  fleet = { car1: car!.id, driver1: driver!.id };
  const { id } = await saveCityTour(ACTOR, null, {
    destinationId: w.kandy.id,
    name: "Kandy City Tour",
    durationMinutes: 240,
    introText: "A relaxed morning in the hill capital.",
    closingText: "Back at the hotel by lunch.",
    stops: [
      { name: "Temple of the Sacred Tooth Relic", kind: "ON_REQUEST", foreign: "10", taxIncluded: true, itineraryText: "Kandy's most sacred temple.", visitMinutes: 60 },
      { name: "Kandy Lake", kind: "ON_REQUEST", foreign: "0", itineraryText: "A calm walk beside the lake." },
      { name: "Tea Museum", kind: "ON_REQUEST", foreign: "0", itineraryText: "How Ceylon tea is made." },
    ],
  });
  const loaded = (await getCityTours([id])).get(id)!;
  tour = { id, stops: Object.fromEntries(loaded.stops.map((s) => [s.name, s.id])) };
});

/** A draft with the tour on 11 January (the Temple and the Lake ticked, the Tea Museum not), then finalised, converted and confirmed unless `upTo` stops it earlier. */
async function booking(upTo: "draft" | "finalized" | "confirmed"): Promise<number> {
  const id = await completeDraft(w, agent.user, { markup: 10 });
  await addCityTour(agent.user, id, { date: "2027-01-11", cityTourId: tour.id, stopIds: [tour.stops["Temple of the Sacred Tooth Relic"]!, tour.stops["Kandy Lake"]!] });
  if (upTo === "draft") return id;
  await submitForReview(agent.user, id);
  await approveQuotation(manager.user, id);
  await agentConfirmWithGuests(agent.user, id);
  if (upTo === "finalized") return id;
  await convertToReservation(manager.user, id, guests);
  await assignResources(manager.user, id, { vehicleId: fleet.car1, driverId: fleet.driver1 });
  await confirmReservation(manager.user, id);
  return id;
}

const tourEntry = (q: Awaited<ReturnType<typeof getQuotation>>) => q.priced.itinerary.find((d) => d.date === "2027-01-11")!.timeline.find((t) => t.text.startsWith("Kandy City Tour"))!;

describe("a city tour's mini itinerary in the day (ADR 0016)", () => {
  it("is built from the stops that are ticked, with times from the tour's start", async () => {
    const id = await booking("draft");
    const entry = tourEntry(await getQuotation(agent.user, id));
    expect(entry.title).toMatch(/^Kandy City Tour \(about 4 h\)$/);
    expect(entry.text).toContain("stops: Temple of the Sacred Tooth Relic, Kandy Lake"); // the short line is still there
    const start = entry.time!;
    const mins = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
    expect(entry.details!.map((d) => d.text)).toEqual([
      "A relaxed morning in the hill capital.",
      "Temple of the Sacred Tooth Relic: Kandy's most sacred temple.",
      "Kandy Lake: A calm walk beside the lake.",
      "Back at the hotel by lunch.",
    ]);
    expect(entry.details![0]!.time).toBeNull();
    expect(mins(entry.details![1]!.time!) - mins(start)).toBe(0);
    expect(mins(entry.details![2]!.time!) - mins(start)).toBe(60); // the Temple's own 60 minutes
    expect(entry.details!.some((d) => d.text.includes("Tea Museum"))).toBe(false);
  });

  it("the Agent can reword it for one quotation; blank or standard wording is dropped, so later changes by Head Office still show", async () => {
    const id = await booking("draft");
    const activity = (await getQuotation(agent.user, id)).plan.activities.find((a) => a.cityTourId === tour.id)!;
    const lake = String(tour.stops["Kandy Lake"]);
    await setCityTourTexts(agent.user, id, activity.id, { intro: "Welcome, Mr and Mrs Smith.", [lake]: "A picnic by the lake.", closing: "", [String(tour.stops["Tea Museum"])]: "Not ticked", "999": "unknown", [String(tour.stops["Temple of the Sacred Tooth Relic"])]: "Kandy's most sacred temple." });
    const q = await getQuotation(agent.user, id);
    expect(q.plan.activities.find((a) => a.id === activity.id)!.textOverrides).toEqual({ intro: "Welcome, Mr and Mrs Smith.", [lake]: "A picnic by the lake.", [String(tour.stops["Tea Museum"])]: "Not ticked" });
    expect(tourEntry(q).details!.map((d) => d.text)).toEqual(["Welcome, Mr and Mrs Smith.", "Temple of the Sacred Tooth Relic: Kandy's most sacred temple.", "Kandy Lake: A picnic by the lake.", "Back at the hotel by lunch."]);
    expect((await fails(setCityTourTexts(agent.user, id, activity.id, { intro: "x".repeat(601) }))).message).toContain("600");
    expect((await fails(setCityTourTexts(agent.user, id, "nope", {}))).message).toContain("no longer on the plan");
    await setCityTourTexts(agent.user, id, activity.id, {});
    expect((await getQuotation(agent.user, id)).plan.activities.find((a) => a.id === activity.id)!.textOverrides).toEqual({});
  });
});

describe("who sees the wording (confirmed bookings only)", () => {
  it("the client link carries it once the booking is confirmed, not before", async () => {
    const finalized = await getItineraryForClient(await booking("finalized"));
    expect(finalized!.days.flatMap((d) => d.timeline).some((t) => t.details)).toBe(false);
    const confirmed = await getItineraryForClient(await booking("confirmed"));
    const entry = confirmed!.days.flatMap((d) => d.timeline).find((t) => t.text.startsWith("Kandy City Tour"))!;
    expect(entry.details!.map((d) => d.text)).toContain("Kandy Lake: A calm walk beside the lake.");
  });

  it("the documents are built with it, and the Itinerary PDF is made", async () => {
    const id = await booking("confirmed");
    const q = await getQuotation(agent.user, id);
    const [res] = await getDb().select().from(reservation).where(eq(reservation.quotationId, id));
    const ctx = await gatherContext(getDb(), res!.id, { reference: q.reference, plan: q.plan, priced: q.priced, startDate: "2027-01-10", endDate: "2027-01-14" }, new Date());
    const entry = ctx.days.flatMap((d) => d.timeline).find((t) => t.text.startsWith("Kandy City Tour"))!;
    expect(entry.details).toHaveLength(4);
    // the tour also gets its own service voucher, carrying the same stops
    const voucher = ctx.activities.find((a) => a.kind === "CITY_TOUR")!;
    expect(voucher.name).toMatch(/^Kandy City Tour/);
    expect(voucher.details).toHaveLength(4);
    expect((await listDocuments(manager.user, id)).some((d) => d.kind === "SERVICE_VOUCHER" && d.subject === `activity:${voucher.id}`)).toBe(true);
    const itinerary = (await listDocuments(manager.user, id)).find((d) => d.kind === "ITINERARY")!;
    const pdf = await getDocumentPdf(manager.user, id, itinerary.latest.id);
    expect(pdf!.bytes.subarray(0, 5).toString()).toBe("%PDF-");
  });
});

describe("the prompt for ChatGPT (option C)", () => {
  it("a Manager gets the plan with the tour's wording and nothing about the guests", async () => {
    const id = await booking("confirmed");
    const prompt = await getItineraryPrompt(manager.user, id);
    expect(prompt).toContain("Serene Travels");
    expect(prompt).toContain("Trip: 2 adults");
    expect(prompt).toContain("Kandy City Tour (about 4 h)");
    expect(prompt).toContain("Kandy Lake: A calm walk beside the lake.");
    expect(prompt).toContain("Hill Hotel");
    for (const private_ of ["Smith", "john@example.test", "+44 20", "quiet room"]) expect(prompt).not.toContain(private_);
    expect(prompt).not.toMatch(/\$\d|USD|total/i);
  });

  it("not for an Agent, and not before the booking is confirmed", async () => {
    const id = await booking("confirmed");
    expect((await fails(getItineraryPrompt(agent.user, id))).message).toContain("permission");
    const early = await booking("finalized");
    expect((await fails(getItineraryPrompt(manager.user, early))).message).toContain("confirmed");
  });
});
