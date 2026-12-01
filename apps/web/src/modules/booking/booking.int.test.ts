import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { makeUser, resetDatabase } from "@/test/db";
import type { SessionUser } from "@/modules/identity";
import { isDomainError } from "@/modules/shared";
import { getDb } from "@/modules/shared/server";
import * as md from "@/modules/masterdata/server";
import { agentConfirm, approveQuotation, getQuotation, listQuotations, submitForReview } from "@/modules/quotation/server";
import {
  acceptClash,
  advanceReservation,
  assignResources,
  cancelReservation,
  confirmReservation,
  convertToReservation,
  getBooking,
  getInvoicePdf,
  reissueInvoice,
  runDailyProgress,
  saveGuestDetails,
  setSettled,
  type GuestDetails,
} from "./server";
import { formatInvoiceNumber } from "./invoicing";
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
let otherAgent: Awaited<ReturnType<typeof makeUser>>;
let otherManager: Awaited<ReturnType<typeof makeUser>>;
let admin: Awaited<ReturnType<typeof makeUser>>;
let fleet: { car1: number; car2: number; driver1: number; driver2: number };

const guests = (over: Partial<GuestDetails> = {}): GuestDetails => ({
  leadName: "John Smith",
  leadEmail: "john@example.test",
  leadPhone: "",
  requests: "Vegetarian meals",
  guests: [
    { name: "John Smith", nationality: "United Kingdom", kind: "ADULT" },
    { name: "Jane Smith", nationality: "United Kingdom", kind: "ADULT" },
  ],
  ...over,
});

beforeEach(async () => {
  await resetDatabase();
  w = await buildWorld();
  manager = await makeUser("MANAGER");
  otherManager = await makeUser("MANAGER");
  agent = await makeUser("AGENT");
  otherAgent = await makeUser("AGENT");
  admin = await makeUser("ADMIN");
  const db = getDb();
  const vehicles = await db
    .insert(md.vehicle)
    .values([
      { registrationNo: "CAR-1", typeId: w.car.id, seatingCapacity: 3 },
      { registrationNo: "CAR-2", typeId: w.car.id, seatingCapacity: 3 },
    ])
    .returning();
  const drivers = await db.insert(md.driver).values([{ name: "Nimal", role: "DRIVER" }, { name: "Sunil", role: "DRIVER" }, { name: "Helper", role: "ASSISTANT" }]).returning();
  fleet = { car1: vehicles[0]!.id, car2: vehicles[1]!.id, driver1: drivers[0]!.id, driver2: drivers[1]!.id };
});

/** The Manager who reviews and runs the booking of `owner`'s quotation (Head Office reviews its own). */
const officeOf = (owner: SessionUser): SessionUser => (owner.id === agent.user.id ? manager.user : owner.id === otherAgent.user.id ? otherManager.user : owner);

/** H/O confirmed: the owner submitted it and the reviewer approved it (the same trip each time: Jan 10-14 2027, two hotels, a Car). */
async function approved(owner: SessionUser = agent.user): Promise<number> {
  const id = await completeDraft(w, owner, { markup: 10 });
  await submitForReview(owner, id);
  await approveQuotation(officeOf(owner), id);
  return id;
}

/** Agent confirmed (ADR 0027): approved, then the owner confirmed that the client accepted. This is what the Manager converts. */
async function finalized(owner: SessionUser = agent.user): Promise<number> {
  const id = await approved(owner);
  await agentConfirmWithGuests(owner, id);
  return id;
}

/** Converted by the Manager, with a vehicle and a driver chosen: ready to confirm unless something clashes. */
async function converted(owner: SessionUser = agent.user, vehicleId = fleet.car1, driverId = fleet.driver1): Promise<number> {
  const id = await finalized(owner);
  await convertToReservation(officeOf(owner), id, guests());
  await assignResources(officeOf(owner), id, { vehicleId, driverId });
  return id;
}

describe("converting a Finalized quotation (FR-11.1, FR-11.4)", () => {
  it("the owner converts it with the guest details; it becomes Converted and stays locked", async () => {
    const id = await finalized();
    const before = await getBooking(manager.user, id);
    expect(before.booking).toBeNull();
    expect(before.canConvert).toBe(true);

    await convertToReservation(manager.user, id, guests());
    const state = await getBooking(manager.user, id);
    expect(state.quotation.status).toBe("CONVERTED");
    expect(state.quotation.frozen).toBe(true);
    expect(state.booking).toMatchObject({ status: "CONVERTED", startDate: "2027-01-10", endDate: "2027-01-14", needsTransport: true });
    expect(state.booking!.lead).toMatchObject({ name: "John Smith", email: "john@example.test" });
    expect(state.booking!.guests.map((g) => g.name)).toEqual(["John Smith", "Jane Smith"]);
    expect(state.booking!.vehicleTypeName).toBe("Car");
    expect(state.booking!.blockers).toEqual(["Choose the vehicle.", "Choose the driver."]);
    expect(state.quotation.events.map((e) => e.kind)).toContain("CONVERTED");
    expect(state.canConvert).toBe(false);
  });

  it("only an Agent-confirmed quotation, by any Manager or Head Office, never by the Agent, and not twice (ADR 0027)", async () => {
    const { createQuotation } = await import("@/modules/quotation/server");
    const { id: draft } = await createQuotation(agent.user);
    expect((await fails(convertToReservation(manager.user, draft, guests()))).code).toBe("not_found");

    const waiting = await approved(); // H/O confirmed, but the Agent has not yet confirmed that the client accepted
    expect((await fails(convertToReservation(manager.user, waiting, guests()))).code).toBe("state");

    const id = await finalized();
    expect((await fails(convertToReservation(agent.user, id, guests()))).code).toBe("forbidden"); // the Agent never converts
    await convertToReservation(manager.user, id, guests());
    expect((await fails(convertToReservation(manager.user, id, guests()))).code).toBe("state");

    const second = await finalized();
    await convertToReservation(admin.user, second, guests()); // Head Office may
  });

  it("needs the lead guest, a way to reach them, and every traveller named", async () => {
    const id = await finalized();
    const noName = await fails(convertToReservation(manager.user, id, guests({ leadName: " " })));
    expect(noName.fieldErrors).toHaveProperty("leadName");
    const noContact = await fails(convertToReservation(manager.user, id, guests({ leadEmail: "", leadPhone: "" })));
    expect(noContact.fieldErrors).toHaveProperty("leadEmail");
    const badEmail = await fails(convertToReservation(manager.user, id, guests({ leadEmail: "not-an-email" })));
    expect(badEmail.fieldErrors).toHaveProperty("leadEmail");
    const oneTraveller = await fails(convertToReservation(manager.user, id, guests({ guests: [{ name: "John Smith", nationality: "", kind: "ADULT" }] })));
    expect(oneTraveller.message).toContain("2 adults");
    expect((await getBooking(manager.user, id)).booking).toBeNull(); // nothing was half-done
  });

  it("an expired quotation cannot be confirmed by the Agent, so it is never converted", async () => {
    const id = await approved();
    const { quotation } = await import("@/modules/quotation/server");
    await getDb().update(quotation).set({ validUntil: "2020-01-01" }).where(eq(quotation.id, id));
    expect((await fails(agentConfirm(agent.user, id))).message).toContain("expired");
    expect((await fails(convertToReservation(manager.user, id, guests()))).code).toBe("state");
  });

  it("the guest details can be corrected until the booking is confirmed", async () => {
    const id = await converted();
    await saveGuestDetails(manager.user, id, guests({ leadPhone: "+44 20 7946 0000", guests: [{ name: "J. Smith", nationality: "", kind: "ADULT" }, { name: "Jane Smith", nationality: "", kind: "ADULT" }] }));
    expect((await getBooking(manager.user, id)).booking!.guests[0]!.name).toBe("J. Smith");
    await confirmReservation(manager.user, id);
    expect((await fails(saveGuestDetails(manager.user, id, guests()))).code).toBe("forbidden");
  });
});

describe("vehicles and drivers (FR-11.2)", () => {
  it("each free vehicle carries its usual driver, for the form to pick when the vehicle is chosen", async () => {
    await getDb().update(md.vehicle).set({ driverId: fleet.driver1 }).where(eq(md.vehicle.id, fleet.car1));
    const id = await finalized();
    await convertToReservation(manager.user, id, guests());
    const b = (await getBooking(manager.user, id)).booking!;
    expect(b.freeVehicles.map((v) => [v.label.split(" ")[0], v.usualDriverId])).toEqual([["CAR-1", fleet.driver1], ["CAR-2", null]]);
  });

  it("offers the free vehicles and drivers, and takes only those", async () => {
    const id = await finalized();
    await convertToReservation(manager.user, id, guests());
    const b = (await getBooking(manager.user, id)).booking!;
    expect(b.freeVehicles.map((v) => v.label.split(" ")[0])).toEqual(["CAR-1", "CAR-2"]);
    expect(b.freeDrivers.map((d) => d.name)).toEqual(["Nimal", "Sunil"]); // the assistant is not offered
    expect((await fails(assignResources(manager.user, id, { vehicleId: 999999, driverId: null }))).code).toBe("invalid");
    await assignResources(manager.user, id, { vehicleId: fleet.car1, driverId: fleet.driver1 });
    const after = (await getBooking(manager.user, id)).booking!;
    expect(after.vehicle?.label).toContain("CAR-1");
    expect(after.driver?.name).toBe("Nimal");
    expect(after.blockers).toEqual([]);
  });

  it("a vehicle or driver on another active booking for those dates is not offered, and frees up when that booking is cancelled", async () => {
    const first = await converted(agent.user, fleet.car1, fleet.driver1);
    const second = await finalized(otherAgent.user);
    await convertToReservation(otherManager.user, second, guests());
    const b = (await getBooking(otherManager.user, second)).booking!;
    expect(b.freeVehicles.map((v) => v.label.split(" ")[0])).toEqual(["CAR-2"]);
    expect(b.freeDrivers.map((d) => d.name)).toEqual(["Sunil"]);
    expect((await fails(assignResources(otherManager.user, second, { vehicleId: fleet.car1, driverId: null }))).code).toBe("invalid");

    await cancelReservation(manager.user, first, "Client changed plans");
    expect((await getBooking(otherManager.user, second)).booking!.freeVehicles).toHaveLength(2);
  });

  it("a vehicle too small for the party is not offered", async () => {
    await getDb().update(md.vehicle).set({ seatingCapacity: 1 }).where(eq(md.vehicle.id, fleet.car1));
    const id = await finalized();
    await convertToReservation(manager.user, id, guests());
    expect((await getBooking(manager.user, id)).booking!.freeVehicles.map((v) => v.label.split(" ")[0])).toEqual(["CAR-2"]);
  });
});

describe("room clashes and who may accept them (FR-11.2, FR-11.3)", () => {
  it("two bookings for the last room of a hotel clash; a Manager accepts it with a reason; then it can be confirmed", async () => {
    await getDb().update(md.propertyRoom).set({ unitCount: 1 }).where(eq(md.propertyRoom.id, w.rooms["Hill Hotel"]!.roomId));
    const first = await converted(agent.user, fleet.car1, fleet.driver1);
    await confirmReservation(manager.user, first);

    const second = await finalized(otherAgent.user);
    await convertToReservation(otherManager.user, second, guests());
    await assignResources(otherManager.user, second, { vehicleId: fleet.car2, driverId: fleet.driver2 });
    const b = (await getBooking(otherManager.user, second)).booking!;
    expect(b.clashes).toHaveLength(1);
    expect(b.clashes[0]).toMatchObject({ kind: "ROOM", override: null });
    expect(b.clashes[0]!.message).toContain("Hill Hotel, Deluxe");
    expect(b.blockers).toHaveLength(1);

    // FR-11.3: not confirmable while the clash stands
    expect((await fails(confirmReservation(otherManager.user, second))).message).toContain("availability clash");
    // an Agent cannot accept it; a Manager can (any Manager, ADR 0029)
    expect((await fails(acceptClash(otherAgent.user, second, b.clashes[0]!.key, "The hotel confirmed by phone"))).code).toBe("forbidden");
    expect((await fails(acceptClash(otherManager.user, second, b.clashes[0]!.key, "ok"))).code).toBe("invalid"); // a reason is required
    await acceptClash(otherManager.user, second, b.clashes[0]!.key, "The hotel confirmed another room by phone");

    const accepted = (await getBooking(otherManager.user, second)).booking!;
    expect(accepted.clashes[0]!.override?.reason).toBe("The hotel confirmed another room by phone");
    expect(accepted.clashes[0]!.overrideBy).toContain("MANAGER");
    expect(accepted.blockers).toEqual([]);
    await confirmReservation(otherManager.user, second);
    expect((await getBooking(otherManager.user, second)).booking!.status).toBe("CONFIRMED");
  });

  it("an accepted vehicle clash goes away when the vehicle is changed to a free one", async () => {
    const id = await converted();
    // CAR-1 is taken by a booking made later through Head Office's override of the rule: simulate by deactivating the vehicle
    await getDb().update(md.vehicle).set({ active: false }).where(eq(md.vehicle.id, fleet.car1));
    const b = (await getBooking(manager.user, id)).booking!;
    expect(b.clashes.map((c) => c.kind)).toEqual(["VEHICLE"]);
    expect((await fails(confirmReservation(manager.user, id))).code).toBe("incomplete");
    await assignResources(manager.user, id, { vehicleId: fleet.car2, driverId: fleet.driver1 });
    expect((await getBooking(manager.user, id)).booking!.clashes).toEqual([]);
  });
});

describe("confirming and the invoice (FR-11.5, FR-12.2 to FR-12.6)", () => {
  it("confirming issues invoice 1 as a PDF, numbered from Settings; the next booking gets the next number", async () => {
    const id = await converted();
    const { invoiceNumber } = await confirmReservation(manager.user, id);
    const year = new Date().getUTCFullYear();
    expect(invoiceNumber).toBe(`INV-${year}-00001`);
    const state = await getBooking(manager.user, id);
    expect(state.booking).toMatchObject({ status: "CONFIRMED" });
    expect(state.booking!.invoice).toMatchObject({ number: invoiceNumber, settled: false });
    expect(state.booking!.invoice!.versions).toHaveLength(1);
    expect(state.booking!.invoice!.versions[0]!.totalCents).toBe(state.quotation.priced.totalCents);

    const pdf = await getInvoicePdf(manager.user, id);
    expect(pdf!.filename).toBe(`${invoiceNumber}.pdf`);
    expect(pdf!.bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf!.bytes.length).toBeGreaterThan(5000);

    const second = await converted(otherAgent.user, fleet.car2, fleet.driver2);
    expect((await confirmReservation(otherManager.user, second)).invoiceNumber).toBe(`INV-${year}-00002`);
  });

  it("the numbering follows the Settings scheme", () => {
    expect(formatInvoiceNumber({ prefix: "INV", digits: 5, includeYear: true }, 2027, 12)).toBe("INV-2027-00012");
    expect(formatInvoiceNumber({ prefix: "SRN", digits: 4, includeYear: false }, 2027, 7)).toBe("SRN-0007");
  });

  it("only the Manager and Head Office who may see the booking can download its invoice", async () => {
    const id = await converted();
    await confirmReservation(manager.user, id);
    expect(await getInvoicePdf(manager.user, id)).not.toBeNull();
    expect(await getInvoicePdf(admin.user, id)).not.toBeNull();
    expect(await getInvoicePdf(agent.user, id)).toBeNull(); // an Agent never sees an invoice (ADR 0027)
    expect((await fails(getInvoicePdf(otherAgent.user, id))).code).toBe("not_found");
    expect(await getInvoicePdf(otherManager.user, id)).not.toBeNull(); // any Manager (ADR 0029)
  });

  it("FR-12.5: a Manager or Head Office marks the invoice Settled or Not settled; an Agent cannot", async () => {
    const id = await converted();
    expect((await fails(setSettled(manager.user, id, true))).code).toBe("state"); // no invoice yet
    await confirmReservation(manager.user, id);
    expect((await fails(setSettled(agent.user, id, true))).code).toBe("forbidden");
    await setSettled(manager.user, id, true);
    expect((await getBooking(manager.user, id)).booking!.invoice).toMatchObject({ settled: true });
    await setSettled(admin.user, id, false);
    expect((await getBooking(manager.user, id)).booking!.invoice).toMatchObject({ settled: false });
  });

  it("FR-12.6: a re-issue adds version 2 under the same number and keeps version 1", async () => {
    const id = await converted();
    const { invoiceNumber } = await confirmReservation(manager.user, id);
    expect((await fails(reissueInvoice(agent.user, id, "Price changed"))).code).toBe("forbidden");
    expect((await fails(reissueInvoice(manager.user, id, " "))).code).toBe("invalid");
    expect(await reissueInvoice(manager.user, id, "Extra night added")).toEqual({ number: invoiceNumber, version: 2 });
    const versions = (await getBooking(manager.user, id)).booking!.invoice!.versions;
    expect(versions.map((v) => v.version)).toEqual([2, 1]);
    expect(versions[0]!.note).toBe("Extra night added");
    expect((await getInvoicePdf(manager.user, id, 1))!.filename).toBe(`${invoiceNumber}.pdf`);
    expect((await getInvoicePdf(manager.user, id, 2))!.filename).toBe(`${invoiceNumber}-v2.pdf`);
    expect((await getInvoicePdf(manager.user, id))!.filename).toBe(`${invoiceNumber}-v2.pdf`); // the latest by default
  });
});

describe("In Progress, Completed and cancelling (FR-11.5, FR-11.6)", () => {
  it("a Manager moves a confirmed trip to In Progress and Completed; Completed frees the vehicle", async () => {
    const id = await converted();
    await confirmReservation(manager.user, id);
    expect((await fails(advanceReservation(agent.user, id, "IN_PROGRESS", "2027-01-10"))).code).toBe("forbidden");
    // the Manager cannot start the trip before its start date (2027-01-10), only from that day
    const early = await fails(advanceReservation(manager.user, id, "IN_PROGRESS", "2027-01-09"));
    expect(early.code).toBe("state");
    expect(early.message).toContain("cannot be started before its start date");
    expect((await getQuotation(agent.user, id)).status).toBe("CONFIRMED");
    await advanceReservation(manager.user, id, "IN_PROGRESS", "2027-01-10");
    expect((await getQuotation(agent.user, id)).status).toBe("IN_PROGRESS");
    expect((await fails(advanceReservation(manager.user, id, "IN_PROGRESS", "2027-01-11"))).code).toBe("state");
    await advanceReservation(manager.user, id, "COMPLETED", "2027-01-11");
    expect((await getQuotation(agent.user, id)).status).toBe("COMPLETED");
    expect((await getQuotation(agent.user, id)).events.map((e) => e.kind)).toEqual(expect.arrayContaining(["CONVERTED", "CONFIRMED", "TRIP_STARTED", "TRIP_COMPLETED"]));
    const other = await finalized(otherAgent.user);
    await convertToReservation(otherManager.user, other, guests());
    expect((await getBooking(otherManager.user, other)).booking!.freeVehicles).toHaveLength(2);
  });

  it("cancelling changes only the status (no refunds), needs a reason and frees what it held", async () => {
    const id = await converted();
    await confirmReservation(manager.user, id);
    expect((await fails(cancelReservation(manager.user, id, " "))).code).toBe("invalid");
    await cancelReservation(manager.user, id, "The client withdrew");
    const q = await getQuotation(agent.user, id);
    expect(q.status).toBe("CANCELLED");
    expect(q.events.find((e) => e.kind === "RESERVATION_CANCELLED")?.comment).toBe("The client withdrew");
    expect((await fails(cancelReservation(manager.user, id, "Again"))).code).toBe("state");
    const b = await getBooking(manager.user, id);
    expect(b.booking!.invoice).not.toBeNull(); // the record stays
  });

  it("the Leaving soon filter lists the trips the dashboard tile counts: booked, not started, starting within 7 days", async () => {
    const id = await converted(); // the trip starts on 2027-01-10
    const leaving = async (today: string) => (await listQuotations(manager.user, { status: "LEAVING_SOON", today })).items.map((i) => i.id);
    expect(await leaving("2027-01-02")).toEqual([]); // 8 days away
    expect(await leaving("2027-01-03")).toEqual([id]); // 7 days away
    expect(await leaving("2027-01-10")).toEqual([id]); // starts today
    expect(await leaving("2027-01-11")).toEqual([]); // already started
    await confirmReservation(manager.user, id);
    expect(await leaving("2027-01-05")).toEqual([id]); // Confirmed counts too
    await advanceReservation(manager.user, id, "IN_PROGRESS", "2027-01-10");
    expect(await leaving("2027-01-10")).toEqual([]); // under way is "on tour", not "leaving soon"
  });

  it("the daily job starts trips on their first day and completes them after their last", async () => {
    const id = await converted();
    await confirmReservation(manager.user, id);
    expect(await runDailyProgress("2027-01-09")).toEqual({ started: 0, completed: 0 });
    expect(await runDailyProgress("2027-01-10")).toEqual({ started: 1, completed: 0 });
    expect((await getQuotation(agent.user, id)).status).toBe("IN_PROGRESS");
    expect(await runDailyProgress("2027-01-14")).toEqual({ started: 0, completed: 0 }); // the last day is still part of the trip
    expect(await runDailyProgress("2027-01-15")).toEqual({ started: 0, completed: 1 });
    expect((await getQuotation(agent.user, id)).status).toBe("COMPLETED");
    expect(await runDailyProgress("2027-02-01")).toEqual({ started: 0, completed: 0 });
  });

  it("the daily job leaves a Converted booking alone, and catches up one that was never started", async () => {
    const waiting = await finalized();
    await convertToReservation(manager.user, waiting, guests());
    const late = await converted(otherAgent.user, fleet.car2, fleet.driver2);
    await confirmReservation(otherManager.user, late);
    const out = await runDailyProgress("2027-03-01");
    expect(out).toEqual({ started: 1, completed: 1 });
    expect((await getQuotation(agent.user, waiting)).status).toBe("CONVERTED");
    expect((await getQuotation(otherAgent.user, late)).status).toBe("COMPLETED");
  });
});

describe("what the Agent sees and cannot do (ADR 0027)", () => {
  it("the Agent confirms once the reviewer approved; before that there is nothing to confirm", async () => {
    const { createQuotation, getQuotation } = await import("@/modules/quotation/server");
    const { id: draft } = await createQuotation(agent.user);
    expect((await fails(agentConfirm(agent.user, draft))).code).toBe("state");
    const id = await completeDraft(w, agent.user, { markup: 10 });
    await submitForReview(agent.user, id);
    expect((await fails(agentConfirm(agent.user, id))).code).toBe("state"); // still under review
    await approveQuotation(manager.user, id);
    expect((await getQuotation(agent.user, id)).can.agentConfirm).toBe(true);
    expect((await fails(agentConfirm(manager.user, id))).code).toBe("forbidden"); // only the owner confirms that their client accepted
    expect((await fails(agentConfirm(otherAgent.user, id))).code).toBe("not_found");
    await agentConfirmWithGuests(agent.user, id);
    const after = await getQuotation(agent.user, id);
    expect(after.status).toBe("AGENT_CONFIRMED");
    expect(after.can.agentConfirm).toBe(false);
    expect(after.events.map((e) => e.kind)).toEqual(expect.arrayContaining(["SUBMITTED", "APPROVED", "AGENT_CONFIRMED"]));
  });

  it("an Agent cannot give the guest details, choose the vehicle, accept a clash, confirm or cancel the booking", async () => {
    const id = await converted();
    expect((await fails(saveGuestDetails(agent.user, id, guests()))).code).toBe("forbidden");
    expect((await fails(assignResources(agent.user, id, { vehicleId: fleet.car2, driverId: fleet.driver2 }))).code).toBe("forbidden");
    expect((await fails(confirmReservation(agent.user, id))).code).toBe("forbidden");
    expect((await fails(cancelReservation(agent.user, id, "Changed my mind"))).code).toBe("forbidden");
    await confirmReservation(manager.user, id); // the Manager does
  });

  it("an Agent sees the status and the vehicle and driver, read-only, and no invoice, availability or working detail", async () => {
    const id = await converted();
    await confirmReservation(manager.user, id);
    const state = await getBooking(agent.user, id);
    expect(state.office).toBe(false);
    const b = state.booking!;
    expect(b.status).toBe("CONFIRMED");
    expect(b.vehicle?.label).toContain("CAR-1");
    expect(b.driver?.name).toBe("Nimal");
    expect(b.invoice).toBeNull();
    expect(b.clashes).toEqual([]);
    expect(b.freeVehicles).toEqual([]);
    expect(b.freeDrivers).toEqual([]);
    expect(Object.values(b.can).some(Boolean)).toBe(false); // nothing to press
    const office = (await getBooking(manager.user, id)).booking!;
    expect(office.invoice).not.toBeNull();
  });
});
