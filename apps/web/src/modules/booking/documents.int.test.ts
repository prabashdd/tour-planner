import { eq, sql } from "drizzle-orm";
import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { makeUser, resetDatabase } from "@/test/db";
import { isDomainError } from "@/modules/shared";
import { getDb } from "@/modules/shared/server";
import * as md from "@/modules/masterdata/server";
import { approveQuotation, getQuotation, submitForReview, updateFlightDetails } from "@/modules/quotation/server";
import { assignResources, confirmReservation, convertToReservation, createCreditNote, getBooking, getCreditNotePdf, getDocumentPdf, listDocuments, managerDashboard, reissueDocuments, saveHotelConfirmation, setSettled, type GuestDetails } from "./server";
import { gatherContext } from "./documents";
import { documentSpecs } from "./doc-context";
import { renderDocument } from "./documents-pdf";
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
let hotelDesk: Awaited<ReturnType<typeof makeUser>>;
let otherAgent: Awaited<ReturnType<typeof makeUser>>;
let fleet: { car1: number; driver1: number };

const guests: GuestDetails = {
  leadName: "John Smith",
  leadEmail: "john@example.test",
  leadPhone: "+44 20 7946 0000",
  requests: "Vegetarian meals; a quiet room",
  guests: [
    { name: "John Smith", nationality: "United Kingdom", kind: "ADULT" },
    { name: "Jane Smith", nationality: "United Kingdom", kind: "ADULT" },
  ],
};

beforeEach(async () => {
  await resetDatabase();
  w = await buildWorld();
  manager = await makeUser("MANAGER");
  hotelDesk = await makeUser("RESERVATION");
  agent = await makeUser("AGENT");
  otherAgent = await makeUser("AGENT");
  const db = getDb();
  await db.update(md.property).set({ phone: "+94 81 222 3333", website: "www.hillhotel.example", address: "12 Lake Road, Kandy" }).where(eq(md.property.id, w.rooms["Hill Hotel"]!.propertyId));
  const [car] = await db.insert(md.vehicle).values({ registrationNo: "CAR-1", typeId: w.car.id, seatingCapacity: 3 }).returning();
  const [driver] = await db.insert(md.driver).values({ name: "Nimal", phone: "+94 77 000 1111", role: "DRIVER" }).returning();
  fleet = { car1: car!.id, driver1: driver!.id };
});

/** The Manager has confirmed the tour: the Itinerary and the service vouchers are made, the hotel vouchers wait for Reservation (ADR 0040). */
async function confirmedByManager(): Promise<number> {
  const id = await completeDraft(w, agent.user, { markup: 10 });
  await submitForReview(agent.user, id);
  await approveQuotation(manager.user, id);
  await agentConfirmWithGuests(agent.user, id);
  await convertToReservation(manager.user, id, guests);
  await assignResources(manager.user, id, { vehicleId: fleet.car1, driverId: fleet.driver1 });
  await confirmReservation(manager.user, id);
  return id;
}

/** ... and Reservation has made the hotel vouchers too: every document of the booking exists. */
async function confirmed(): Promise<number> {
  const id = await confirmedByManager();
  await reissueDocuments(hotelDesk.user, id, "Hotels booked");
  return id;
}

describe("the documents of a confirmed booking (FR-12.1, FR-12.3)", () => {
  it("confirming makes the Itinerary, a Reservation Voucher for each hotel, the driver's voucher, the guide's and one voucher per activity (ADR 0028)", async () => {
    const id = await confirmed();
    const docs = await listDocuments(manager.user, id);
    expect(docs.map((d) => [d.kind, d.subject, d.title, d.latest.version])).toEqual([
      ["ITINERARY", "", "Itinerary", 1],
      ["RESERVATION_VOUCHER", "stay:0", "Reservation voucher: Hill Hotel", 1],
      ["RESERVATION_VOUCHER", "stay:1", "Reservation voucher: Rock Hotel", 1],
      ["SERVICE_VOUCHER", expect.stringMatching(/^activity:/), "Service voucher: Temple of the Tooth", 1],
      ["SERVICE_VOUCHER", "guide", "Service voucher: guide", 1],
      ["SERVICE_VOUCHER", "transport", "Service voucher: driver and vehicle", 1],
    ]);
    for (const d of docs) {
      const pdf = await getDocumentPdf(manager.user, id, d.latest.id);
      expect(pdf!.bytes.subarray(0, 5).toString()).toBe("%PDF-");
      expect(pdf!.bytes.length).toBeGreaterThan(2500);
    }
    const first = await getDocumentPdf(manager.user, id, docs[0]!.latest.id);
    expect(first!.filename).toMatch(/^QT-\d{4}-0001-Itinerary\.pdf$/);
  });

  it("says what each reader needs, with links instead of photos", async () => {
    const id = await confirmed();
    const q = await getQuotation(agent.user, id);
    const [res] = await getDb().select().from(reservation).where(eq(reservation.quotationId, id));
    const ctx = await gatherContext(getDb(), res!.id, { reference: q.reference, plan: q.plan, priced: q.priced, startDate: "2027-01-10", endDate: "2027-01-14" }, new Date());
    expect(ctx.lead).toEqual({ name: "John Smith", email: "john@example.test", phone: "+44 20 7946 0000" });
    expect(ctx.guests.map((g) => g.name)).toEqual(["John Smith", "Jane Smith"]);
    expect(ctx.requests).toBe("Vegetarian meals; a quiet room");
    expect(ctx.transport).toMatchObject({ registration: "CAR-1", vehicleType: "Car", driverName: "Nimal", driverPhone: "+94 77 000 1111" });
    const hill = ctx.stays[0]!;
    expect(hill).toMatchObject({ property: "Hill Hotel", destination: "Kandy", phone: "+94 81 222 3333", address: "12 Lake Road, Kandy", checkIn: "2027-01-10", checkOut: "2027-01-12", nights: 2 });
    expect(hill.website).toBe("https://www.hillhotel.example/");
    expect(new URL(hill.mapsLink).searchParams.get("query")).toBe("Hill Hotel, Kandy, Sri Lanka");
    expect(hill.mealPlan).toMatch(/Bed and Breakfast/);
    expect(ctx.stays[1]!.website).toBeNull(); // no website on file: no link, not a broken one
    expect(ctx.places.map((p) => [p.name, p.destination])).toEqual([["Temple of the Tooth", "Kandy"]]);
    expect(ctx.places[0]!.mapsLink).toContain("google.com/maps/search");
    expect(ctx.days.length).toBe(5);
  });

  it("an activity voucher says when and where, and a guide voucher appears only when a guide is booked", async () => {
    const id = await confirmed();
    const q = await getQuotation(agent.user, id);
    const [res] = await getDb().select().from(reservation).where(eq(reservation.quotationId, id));
    const ctx = await gatherContext(getDb(), res!.id, { reference: q.reference, plan: q.plan, priced: q.priced, startDate: "2027-01-10", endDate: "2027-01-14" }, new Date());
    expect(ctx.activities).toHaveLength(1);
    expect(ctx.activities[0]).toMatchObject({ name: "Temple of the Tooth", kind: "ATTRACTION", date: "2027-01-11", dayNumber: 2, tukTuk: false, details: [] });
    expect(ctx.activities[0]!.mapsLink).toContain("google.com/maps/search");
    expect(ctx.transport!.guide).toBeTruthy();
    const specs = documentSpecs(ctx);
    expect(specs.map((s) => s.subject)).toContain("guide");
    const noGuide = { ...ctx, transport: { ...ctx.transport!, guide: null } };
    expect(documentSpecs(noGuide).some((s) => s.subject === "guide")).toBe(false);
    for (const spec of specs.filter((s) => s.subject === "guide" || s.subject.startsWith("activity:"))) {
      const pdf = await renderDocument(spec, ctx);
      expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
      expect(pdf.length).toBeGreaterThan(2500);
    }
  });

  it("the uploaded pictures of the trip go on the Itinerary and nowhere else (ADR 0025)", async () => {
    const id = await confirmed();
    const q = await getQuotation(agent.user, id);
    const [res] = await getDb().select().from(reservation).where(eq(reservation.quotationId, id));
    const source = { reference: q.reference, plan: q.plan, priced: q.priced, startDate: "2027-01-10", endDate: "2027-01-14" };
    const before = await gatherContext(getDb(), res!.id, source, new Date());
    expect(before.pictures).toEqual({ days: {}, vehicle: null });
    const png = await sharp({ create: { width: 1200, height: 800, channels: 3, background: "#aa3366" } }).png().toBuffer();
    await md.addImage(manager.id, "destination", w.kandy.id, png, "");
    await md.addImage(manager.id, "attraction", w.temple.id, png, "");
    await md.addImage(manager.id, "vehicle_type", w.car.id, png, ""); // the booked vehicle is a Car: it has none of its own, so its type's shows
    const after = await gatherContext(getDb(), res!.id, source, new Date());
    expect(Object.values(after.pictures.days).flat().map((p) => p.label)).toEqual(["Kandy", "Temple of the Tooth"]);
    expect((await sharp(Object.values(after.pictures.days).flat()[0]!.data).metadata()).format).toBe("jpeg");
    expect(after.pictures.vehicle?.label).toBe("Car");
    const itinerarySpec = documentSpecs(after).find((x) => x.kind === "ITINERARY")!;
    const [plain, withPictures] = [await renderDocument(itinerarySpec, before), await renderDocument(itinerarySpec, after)];
    expect(withPictures.subarray(0, 5).toString()).toBe("%PDF-");
    expect(withPictures.length).toBeGreaterThan(plain.length);
    const voucher = documentSpecs(after).find((x) => x.kind === "RESERVATION_VOUCHER")!;
    expect((await renderDocument(voucher, after)).length).toBe((await renderDocument(voucher, before)).length); // the vouchers carry no pictures
  });

  it("no price, cost or margin gets into what a document is built from", async () => {
    const id = await confirmed();
    const q = await getQuotation(agent.user, id);
    const [res] = await getDb().select().from(reservation).where(eq(reservation.quotationId, id));
    const ctx = await gatherContext(getDb(), res!.id, { reference: q.reference, plan: q.plan, priced: q.priced, startDate: "2027-01-10", endDate: "2027-01-14" }, new Date());
    const { docs: _wording, ...built } = ctx; // the fixed wording from Settings (policies) may say "cost" or "USD"; it is not a price
    const text = JSON.stringify(built);
    expect(text).not.toMatch(/cents|Cents|price|Price|markup|margin|subtotal|total(?!Km)|sell|cost|\$\s?\d|USD/);
    // and no personal identifiers beyond what the Agent entered: names, not passport numbers
    expect(Object.keys(ctx.guests[0]!).sort()).toEqual(["kind", "name", "nationality"]);
  });

  it("the Manager sees all of them; the Agent sees only the Itinerary, and can download only that (ADR 0027)", async () => {
    const id = await confirmed();
    const docs = await listDocuments(manager.user, id);
    expect(docs.length).toBe(6); // the team's Manager sees every document
    expect((await listDocuments(manager.user, id)).map((d) => d.kind)).toEqual(expect.arrayContaining(["ITINERARY", "RESERVATION_VOUCHER", "SERVICE_VOUCHER"]));

    const seenByAgent = await listDocuments(agent.user, id);
    expect(seenByAgent.map((d) => d.kind)).toEqual(["ITINERARY"]);
    const voucher = docs.find((d) => d.kind !== "ITINERARY")!;
    expect(await getDocumentPdf(agent.user, id, voucher.latest.id)).toBeNull(); // not even by guessing a voucher's id
    expect((await getDocumentPdf(agent.user, id, seenByAgent[0]!.latest.id))!.filename).toMatch(/Itinerary\.pdf$/);

    expect((await fails(listDocuments(otherAgent.user, id))).code).toBe("not_found");
    expect((await fails(getDocumentPdf(otherAgent.user, id, docs[0]!.latest.id))).code).toBe("not_found");
    expect(await getDocumentPdf(manager.user, id, 999999)).toBeNull();
  });
});

describe("who at the hotel confirmed, and which Manager took it (ADR 0030)", () => {
  it("Reservation records it for each hotel; it shows in the booking and on that hotel's voucher only", async () => {
    const id = await confirmed();
    const before = (await getBooking(hotelDesk.user, id)).booking!;
    expect(before.hotels.map((h) => [h.property, h.confirmation])).toEqual([["Hill Hotel", null], ["Rock Hotel", null]]);
    expect(before.can.hotels).toBe(true); // also after the booking is Confirmed
    expect((await getBooking(manager.user, id)).booking!.can.hotels).toBe(false); // a Manager reads it, Reservation writes it (ADR 0040)

    await saveHotelConfirmation(hotelDesk.user, id, 0, { hotelContact: "Kamal, front office", reference: "HH-4471", confirmedOn: "2027-01-02" });
    const after = (await getBooking(hotelDesk.user, id)).booking!;
    expect(after.hotels[0]!.confirmation).toMatchObject({ hotelContact: "Kamal, front office", reference: "HH-4471", confirmedOn: "2027-01-02", managerName: expect.stringContaining(hotelDesk.user.firstName) });
    expect(after.hotels[1]!.confirmation).toBeNull();

    // changing it replaces the one row; the voucher reads it on the next issue
    await saveHotelConfirmation(hotelDesk.user, id, 0, { hotelContact: "Kamal, reservations", confirmedOn: "2027-01-03" });
    expect((await getBooking(manager.user, id)).booking!.hotels[0]!.confirmation).toMatchObject({ hotelContact: "Kamal, reservations", reference: "" }); // the Manager sees it
    const q = await getQuotation(agent.user, id);
    const [res] = await getDb().select().from(reservation).where(eq(reservation.quotationId, id));
    const ctx = await gatherContext(getDb(), res!.id, { reference: q.reference, plan: q.plan, priced: q.priced, startDate: "2027-01-10", endDate: "2027-01-14" }, new Date());
    expect(ctx.stays[0]!.confirmation).toMatchObject({ hotelContact: "Kamal, reservations" });
    expect(ctx.stays[1]!.confirmation).toBeNull();
    const [hill, rock] = documentSpecs(ctx).filter((x) => x.kind === "RESERVATION_VOUCHER");
    for (const spec of [hill!, rock!]) expect((await renderDocument(spec, ctx)).subarray(0, 5).toString()).toBe("%PDF-");
    expect((await reissueDocuments(hotelDesk.user, id, "Hotel confirmation recorded")).issued).toBe(2); // the two hotel vouchers
  });

  it("only Reservation or Head Office, for a real hotel stay, with a name", async () => {
    const id = await confirmed();
    const ok = { hotelContact: "Kamal", confirmedOn: "2027-01-02" };
    expect((await fails(saveHotelConfirmation(agent.user, id, 0, ok))).code).toBe("forbidden");
    expect((await fails(saveHotelConfirmation(manager.user, id, 0, ok))).code).toBe("forbidden"); // a Manager sees the hotel side but does not do it
    expect((await fails(saveHotelConfirmation(hotelDesk.user, id, 5, ok))).code).toBe("not_found");
    expect((await fails(saveHotelConfirmation(hotelDesk.user, id, 0, { ...ok, hotelContact: " " }))).fieldErrors).toHaveProperty("hotelContact");
    expect((await fails(saveHotelConfirmation(hotelDesk.user, id, 0, { ...ok, confirmedOn: "soon" }))).fieldErrors).toHaveProperty("confirmedOn");
    expect((await getBooking(agent.user, id)).booking!.hotels).toEqual([]); // an Agent does not see it
  });
});

describe("who makes which documents (ADR 0040)", () => {
  it("confirming makes the Itinerary and the service vouchers; the hotel vouchers wait for Reservation, and a Manager cannot make them", async () => {
    const id = await confirmedByManager();
    expect((await listDocuments(manager.user, id)).map((d) => d.kind)).toEqual(["ITINERARY", "SERVICE_VOUCHER", "SERVICE_VOUCHER", "SERVICE_VOUCHER"]);
    expect((await getBooking(hotelDesk.user, id)).booking!.can.hotelVouchers).toBe(true);
    expect((await getBooking(manager.user, id)).booking!.can.hotelVouchers).toBe(false);

    expect(await reissueDocuments(manager.user, id, "Anything")).toEqual({ issued: 4 }); // never the hotel vouchers
    expect((await listDocuments(manager.user, id)).some((d) => d.kind === "RESERVATION_VOUCHER")).toBe(false);

    expect(await reissueDocuments(hotelDesk.user, id, "Hotels booked")).toEqual({ issued: 2 });
    const docs = await listDocuments(manager.user, id);
    expect(docs.filter((d) => d.kind === "RESERVATION_VOUCHER").map((d) => d.title)).toEqual(["Reservation voucher: Hill Hotel", "Reservation voucher: Rock Hotel"]);
    // a Manager sees and downloads them
    const voucher = docs.find((d) => d.kind === "RESERVATION_VOUCHER")!;
    expect((await getDocumentPdf(manager.user, id, voucher.latest.id))!.bytes.subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("each office role sees the documents of its own part and the Itinerary, and issues only its own", async () => {
    const id = await confirmed();
    const transport = await makeUser("TRANSPORT");
    const accounts = await makeUser("ACCOUNTS");
    const kinds = async (u: typeof manager) => [...new Set((await listDocuments(u.user, id)).map((d) => d.kind))];
    expect(await kinds(hotelDesk)).toEqual(["ITINERARY", "RESERVATION_VOUCHER"]);
    expect(await kinds(transport)).toEqual(["ITINERARY", "SERVICE_VOUCHER"]);
    expect(await kinds(accounts)).toEqual(["ITINERARY"]);

    expect(await reissueDocuments(transport.user, id, "Driver changed")).toEqual({ issued: 3 }); // the service vouchers
    expect((await fails(reissueDocuments(accounts.user, id, "Nothing to do"))).code).toBe("forbidden");
    const hotelVoucher = (await listDocuments(hotelDesk.user, id)).find((d) => d.kind === "RESERVATION_VOUCHER")!;
    expect(await getDocumentPdf(transport.user, id, hotelVoucher.latest.id)).toBeNull();
  });
});

describe("the hotel order's rate, remarks and sign-off (ADR 0034)", () => {
  it("keeps the agreed rate, who approved it and the remarks, and puts them on the voucher context with the nights and who issued it", async () => {
    const id = await confirmed();
    await saveHotelConfirmation(hotelDesk.user, id, 0, { hotelContact: "Kamal", confirmedOn: "2027-01-02", agreedRate: "DBL BB 85 USD PRPN", rateApprovedBy: "Ms Nadee", remarks: "Good rooms with a view\nRooms next to each other" });
    expect((await getBooking(manager.user, id)).booking!.hotels[0]!.confirmation).toMatchObject({ agreedRate: "DBL BB 85 USD PRPN", rateApprovedBy: "Ms Nadee", remarks: "Good rooms with a view\nRooms next to each other" });
    const q = await getQuotation(agent.user, id);
    const [res] = await getDb().select().from(reservation).where(eq(reservation.quotationId, id));
    const ctx = await gatherContext(getDb(), res!.id, { reference: q.reference, plan: q.plan, priced: q.priced, startDate: "2027-01-10", endDate: "2027-01-14" }, new Date(), manager.user.id);
    const hill = ctx.stays[0]!;
    expect(hill.confirmation).toMatchObject({ agreedRate: "DBL BB 85 USD PRPN", rateApprovedBy: "Ms Nadee" });
    expect(hill.nightly.map((n) => n.date)).toEqual(["2027-01-10", "2027-01-11"]);
    expect(hill.nightly[0]!.basis).toBe("BB");
    expect(hill.roomCounts.single + hill.roomCounts.double + hill.roomCounts.triple + hill.roomCounts.family).toBe(hill.rooms.length);
    expect(ctx.printedBy?.name).toBe(`${manager.user.firstName} ${manager.user.lastName}`.trim());
    expect(ctx.docs).toMatchObject({ orderReferenceFormat: "{ref}/H{n}", confirmDays: 1 });
    expect(ctx.includes.some((x) => /accommodation/.test(x))).toBe(true);
    const spec = documentSpecs(ctx).find((x) => x.subject === "stay:0")!;
    expect((await renderDocument(spec, ctx, 2)).subarray(0, 5).toString()).toBe("%PDF-");
  });
});

describe("the flights on the documents (ADR 0035)", () => {
  it("print the flights entered at confirmation or corrected later, not the plan's, once the documents are issued again", async () => {
    const id = await confirmed();
    const q = await getQuotation(agent.user, id);
    const [res] = await getDb().select().from(reservation).where(eq(reservation.quotationId, id));
    const source = { reference: q.reference, plan: q.plan, priced: q.priced, startDate: "2027-01-10", endDate: "2027-01-14" };
    expect((await gatherContext(getDb(), res!.id, source, new Date())).arrival).toEqual({ flight: "UL504", time: "08:00" }); // the plan's own
    const ctx = await gatherContext(getDb(), res!.id, { ...source, flights: { arrivalFlight: "EK 650", arrivalTime: "09:05", departureFlight: "UL 505", departureTime: "21:30" } }, new Date());
    expect(ctx.arrival).toEqual({ flight: "EK 650", time: "09:05" });
    expect(ctx.departure).toEqual({ flight: "UL 505", time: "21:30" });

    await updateFlightDetails(manager.user, id, { arrivalFlight: "EK 650", arrivalTime: "09:05", departureFlight: "UL 505", departureTime: "21:30" });
    expect((await reissueDocuments(manager.user, id, "Flight changed")).issued).toBe(4); // the Itinerary and the three service vouchers
  });
});

describe("credit notes (ADR 0034)", () => {
  it("a Manager takes an amount off the invoice; each has its own number and PDF, and the total cannot pass the invoice", async () => {
    const id = await confirmed();
    const invoiceTotal = (await getBooking(manager.user, id)).booking!.invoice!.versions[0]!.totalCents;
    expect((await getBooking(manager.user, id)).booking!.can.creditNote).toBe(true);
    expect((await getBooking(agent.user, id)).booking!.can.creditNote).toBe(false);

    expect((await fails(createCreditNote(agent.user, id, { amount: "10", reason: "Hotel changed" }))).code).toBe("forbidden");
    expect((await fails(createCreditNote(manager.user, id, { amount: "ten", reason: "Hotel changed" }))).fieldErrors).toHaveProperty("amount");
    expect((await fails(createCreditNote(manager.user, id, { amount: "0", reason: "Hotel changed" }))).fieldErrors).toHaveProperty("amount");
    expect((await fails(createCreditNote(manager.user, id, { amount: "10", reason: " " }))).fieldErrors).toHaveProperty("reason");

    const first = await createCreditNote(manager.user, id, { amount: "12.50", reason: "One night fewer at Hill Hotel" });
    expect(first.number).toMatch(/^CN-\d{4}-00001$/);
    const second = await createCreditNote(manager.user, id, { amount: "5", reason: "Entrance fee refunded" });
    expect(second.number).toMatch(/^CN-\d{4}-00002$/);
    const over = await fails(createCreditNote(manager.user, id, { amount: String(invoiceTotal / 100), reason: "Too much" }));
    expect(over.fieldErrors).toHaveProperty("amount");

    const notes = (await getBooking(manager.user, id)).booking!.invoice!.creditNotes;
    expect(notes.map((n) => [n.number, n.amountCents, n.reason])).toEqual([
      [second.number, 500, "Entrance fee refunded"],
      [first.number, 1250, "One night fewer at Hill Hotel"],
    ]);
    const pdf = await getCreditNotePdf(manager.user, id, notes[1]!.id);
    expect(pdf!.filename).toBe(`${first.number}.pdf`);
    expect(pdf!.bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect(await getCreditNotePdf(agent.user, id, notes[1]!.id)).toBeNull(); // an Agent never sees one
    expect((await fails(getCreditNotePdf(otherAgent.user, id, notes[1]!.id))).code).toBe("not_found");
  });
});

describe("the Manager's dashboard (ADR 0036)", () => {
  const TODAY = "2027-01-05"; // the trip starts on the 10th: five days away

  it("says what each trip still lacks, in order, and the lack goes away as it is put right", async () => {
    const id = await confirmed();
    let d = await managerDashboard(manager.user, TODAY);
    expect(d.tiles).toMatchObject({ toReview: 0, toConvert: 0, toConfirm: 0, leavingSoon: 1, onTour: 0 });
    expect(d.departures).toHaveLength(1);
    expect(d.departures[0]).toMatchObject({ id, daysAway: 5, hotelsConfirmed: 0, hotelsTotal: 2, vehicle: true, driver: true, flights: true, documents: "current" });
    expect(d.needs).toEqual([expect.objectContaining({ kind: "SOON", id, urgent: true, detail: "hotel confirmation missing (0 of 2)", when: "starts in 5 days" })]);
    expect(d.fleet).toMatchObject({ vehiclesOnTour: 1, driversOnTour: 1 });

    await saveHotelConfirmation(hotelDesk.user, id, 0, { hotelContact: "Kamal", confirmedOn: "2027-01-02" });
    await saveHotelConfirmation(hotelDesk.user, id, 1, { hotelContact: "Sunil", confirmedOn: "2027-01-02" });
    d = await managerDashboard(manager.user, TODAY);
    expect(d.departures[0]).toMatchObject({ hotelsConfirmed: 2, documents: "stale" }); // confirmed after the documents were issued
    expect(d.needs[0]!.detail).toBe("documents need issuing again");

    await reissueDocuments(hotelDesk.user, id, "Hotel confirmations recorded");
    d = await managerDashboard(manager.user, TODAY);
    expect(d.departures[0]).toMatchObject({ documents: "current" });
    expect(d.needs).toEqual([]);

    // a trip further off is on the list only when it is within the 14 days; nothing is flagged for it
    expect((await managerDashboard(manager.user, "2026-12-20")).departures).toEqual([]);
  });

  it("draws the trip on its vehicle's lane for the next 30 days, amber while something is missing", async () => {
    const id = await confirmed();
    let d = await managerDashboard(manager.user, TODAY);
    const lane = d.timeline.lanes.find((l) => l.label === "CAR-1")!;
    expect(lane.rows[0]![0]).toMatchObject({ id, startCol: 5, span: 5, ready: false, gaps: ["hotel confirmation missing (0 of 2)"] });
    await saveHotelConfirmation(hotelDesk.user, id, 0, { hotelContact: "Kamal", confirmedOn: "2027-01-02" });
    await saveHotelConfirmation(hotelDesk.user, id, 1, { hotelContact: "Sunil", confirmedOn: "2027-01-02" });
    await reissueDocuments(hotelDesk.user, id, "Hotel confirmations recorded");
    d = await managerDashboard(manager.user, TODAY);
    expect(d.timeline.lanes.find((l) => l.label === "CAR-1")!.rows[0]![0]!.ready).toBe(true);
  });

  it("puts what waits on a Manager in Needs you: a quotation to review and one to convert; never the reader's own", async () => {
    const review = await completeDraft(w, agent.user, { markup: 8 });
    await submitForReview(agent.user, review);
    const convert = await completeDraft(w, agent.user, { markup: 8 });
    await submitForReview(agent.user, convert);
    await approveQuotation(manager.user, convert);
    await agentConfirmWithGuests(agent.user, convert);
    const own = await completeDraft(w, manager.user, { markup: 8 });
    await submitForReview(manager.user, own);

    const d = await managerDashboard(manager.user, TODAY);
    expect(d.tiles).toMatchObject({ toReview: 1, toConvert: 1 });
    expect(d.needs.map((n) => [n.kind, n.id])).toEqual([["REVIEW", review], ["CONVERT", convert]]);
    expect(d.needs[0]!.detail).toContain("markup 8%");
  });

  it("adds up the invoices not yet settled, net of credit notes", async () => {
    const id = await confirmed();
    const total = (await getBooking(manager.user, id)).booking!.invoice!.versions[0]!.totalCents;
    expect((await managerDashboard(manager.user, TODAY)).invoices).toEqual({ count: 1, cents: total });
    await createCreditNote(manager.user, id, { amount: "5", reason: "Entrance fee refunded" });
    expect((await managerDashboard(manager.user, TODAY)).invoices).toEqual({ count: 1, cents: total - 500 });
    await setSettled(manager.user, id, true);
    expect((await managerDashboard(manager.user, TODAY)).invoices).toEqual({ count: 0, cents: 0 });
  });

  it("is for Managers and Head Office only", async () => {
    expect((await fails(managerDashboard(agent.user, TODAY))).code).toBe("forbidden");
  });
});

describe("issuing the documents again (FR-12.6)", () => {
  it("adds version 2 of every document and keeps version 1", async () => {
    const id = await confirmed();
    expect((await fails(reissueDocuments(agent.user, id, "Hotel changed phone"))).code).toBe("forbidden");
    expect((await fails(reissueDocuments(manager.user, id, " "))).code).toBe("invalid");
    expect(await reissueDocuments(manager.user, id, "Driver changed")).toEqual({ issued: 4 }); // the Itinerary and the service vouchers: the hotel vouchers are Reservation's
    expect(await reissueDocuments(hotelDesk.user, id, "Driver changed")).toEqual({ issued: 2 });
    const docs = await listDocuments(manager.user, id);
    expect(docs.every((d) => d.latest.version === 2 && d.latest.note === "Driver changed" && d.earlier.map((e) => e.version).join() === "1")).toBe(true);
    const old = await getDocumentPdf(manager.user, id, docs[0]!.earlier[0]!.id);
    const latest = await getDocumentPdf(manager.user, id, docs[0]!.latest.id);
    expect(old!.filename).toMatch(/Itinerary\.pdf$/);
    expect(latest!.filename).toMatch(/Itinerary-v2\.pdf$/);
    expect(old!.bytes.length).toBeGreaterThan(2500); // the old one is still there, intact
  });

  it("can issue the Itinerary alone: the vouchers stay as they were", async () => {
    const id = await confirmed();
    expect(await reissueDocuments(manager.user, id, "New itinerary layout", "itinerary")).toEqual({ issued: 1 });
    const docs = await listDocuments(manager.user, id);
    const by = (kind: string) => docs.filter((d) => d.kind === kind);
    expect(by("ITINERARY")[0]!.latest).toMatchObject({ version: 2, note: "New itinerary layout" });
    expect(by("SERVICE_VOUCHER").every((d) => d.latest.version === 1)).toBe(true);
    expect((await fails(reissueDocuments(hotelDesk.user, id, "Only the itinerary", "itinerary"))).code).toBe("forbidden"); // the hotel desk does not issue the Itinerary
  });

  it("only for a confirmed booking", async () => {
    const id = await completeDraft(w, agent.user, { markup: 10 });
    await submitForReview(agent.user, id);
    await approveQuotation(manager.user, id);
    await agentConfirmWithGuests(agent.user, id);
    await convertToReservation(manager.user, id, guests);
    expect((await fails(reissueDocuments(manager.user, id, "Too early"))).code).toBe("state");
    expect(await listDocuments(manager.user, id)).toEqual([]); // nothing is issued before confirmation
  });

  it("the Itinerary follows the owner's template: the route is on the map, the fixed pages come from Settings (ADR 0082)", async () => {
    const id = await confirmed();
    const q = await getQuotation(agent.user, id);
    const [res] = await getDb().select().from(reservation).where(eq(reservation.quotationId, id));
    const source = { reference: q.reference, plan: q.plan, priced: q.priced, startDate: "2027-01-10", endDate: "2027-01-14" };
    const bare = await gatherContext(getDb(), res!.id, source, new Date());
    expect(bare.route).toEqual([]); // no destination has a position yet: no map, never a wrong one
    await getDb().execute(sql`update masterdata.destination set latitude = 7.29, longitude = 80.63 where name = 'Kandy'`);
    await getDb().execute(sql`update masterdata.destination set latitude = 6.93, longitude = 79.86 where name <> 'Kandy'`);
    const ctx = await gatherContext(getDb(), res!.id, source, new Date());
    expect(ctx.route[0]).toMatchObject({ kind: "AIRPORT" });
    expect(ctx.route.at(-1)).toMatchObject({ kind: "AIRPORT" });
    expect(ctx.route.filter((r) => r.kind === "STAY").map((r) => r.name)).toContain("Kandy");
    const settings = { ...ctx.docs, about: ["Capital | Colombo"], notes: ["Keep your passport safe."], cancellation: ["Cancellations beyond 30 days - waived off."], payment: ["25% on confirmation."], paymentModes: ["TT"], dos: ["Dress modestly."], donts: ["Do not litter."] };
    const spec = documentSpecs(ctx).find((x) => x.kind === "ITINERARY")!;
    const plain = await renderDocument(spec, { ...ctx, docs: { ...ctx.docs, about: [], notes: [], cancellation: [], payment: [], paymentModes: [], dos: [], donts: [] } });
    const full = await renderDocument(spec, { ...ctx, docs: settings });
    expect(full.subarray(0, 5).toString()).toBe("%PDF-");
    expect(full.length).toBeGreaterThan(plain.length); // the fixed pages add pages
    if (process.env.ITINERARY_SAMPLE) await (await import("node:fs/promises")).writeFile(process.env.ITINERARY_SAMPLE, await renderDocument(spec, ctx)); // as issued with the default wording
  });

  it("the hotel Reservation Voucher carries the Serene emails, the foot contacts and the guide room policy from Settings", async () => {
    const id = await confirmed();
    const q = await getQuotation(agent.user, id);
    const [res] = await getDb().select().from(reservation).where(eq(reservation.quotationId, id));
    const source = { reference: q.reference, plan: q.plan, priced: q.priced, startDate: "2027-01-10", endDate: "2027-01-14" };
    const ctx = await gatherContext(getDb(), res!.id, source, new Date());
    expect(ctx.docs.voucherEmails).toEqual(["info@serenetravels.lk", "sl.ops3@serenetravels.lk"]);
    expect(ctx.docs.voucherContacts).toEqual(["Accounts (Dep) Contact Number | 0717466507 / 0706846027", "Reservation Hotline | 0717466434"]);
    expect(ctx.docs.guideRoomPolicy).toEqual([]); // Head Office writes the wording; until then nothing is printed
    const spec = documentSpecs(ctx).find((x) => x.kind === "RESERVATION_VOUCHER")!;
    const bare = await renderDocument(spec, { ...ctx, docs: { ...ctx.docs, voucherEmails: [], voucherContacts: [], guideRoomPolicy: [] } });
    const full = await renderDocument(spec, { ...ctx, docs: { ...ctx.docs, guideRoomPolicy: ["The guide and driver share one room."] } });
    expect(full.subarray(0, 5).toString()).toBe("%PDF-");
    expect(full.length).toBeGreaterThan(bare.length);
    if (process.env.VOUCHER_SAMPLE) await (await import("node:fs/promises")).writeFile(process.env.VOUCHER_SAMPLE, full);
  });
});
