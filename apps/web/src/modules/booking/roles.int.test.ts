import { beforeEach, describe, expect, it } from "vitest";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { makeUser, resetDatabase } from "@/test/db";
import { isDomainError } from "@/modules/shared";
import { getDb } from "@/modules/shared/server";
import * as md from "@/modules/masterdata/server";
import { approveQuotation, getQuotation, listQuotations, submitForReview } from "@/modules/quotation/server";
import {
  acceptClash,
  advanceReservation,
  assignResources,
  cancelReservation,
  confirmReservation,
  convertToReservation,
  createCreditNote,
  getBooking,
  getInvoicePdf,
  reissueDocuments,
  reissueInvoice,
  saveGuestDetails,
  saveHotelConfirmation,
  setSettled,
  bookingsNeeding,
  workDashboard,
  type GuestDetails,
} from "./server";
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

type TestUser = Awaited<ReturnType<typeof makeUser>>;
let w: World;
let manager: TestUser;
let agent: TestUser;
let reservation: TestUser;
let transport: TestUser;
let accounts: TestUser;
let fleet: { car1: number; driver1: number };

const guests: GuestDetails = {
  leadName: "John Smith",
  leadEmail: "john@example.test",
  leadPhone: "+44 20 7946 0000",
  requests: "",
  guests: [
    { name: "John Smith", nationality: "United Kingdom", kind: "ADULT" },
    { name: "Jane Smith", nationality: "United Kingdom", kind: "ADULT" },
  ],
};

beforeEach(async () => {
  await resetDatabase();
  w = await buildWorld();
  manager = await makeUser("MANAGER");
  agent = await makeUser("AGENT");
  reservation = await makeUser("RESERVATION");
  transport = await makeUser("TRANSPORT");
  accounts = await makeUser("ACCOUNTS");
  const db = getDb();
  const [car] = await db.insert(md.vehicle).values({ registrationNo: "CAR-1", typeId: w.car.id, seatingCapacity: 3 }).returning();
  const [driver] = await db.insert(md.driver).values({ name: "Nimal", phone: "+94 77 000 1111", role: "DRIVER" }).returning();
  fleet = { car1: car!.id, driver1: driver!.id };
});

async function agentConfirmed(): Promise<number> {
  const id = await completeDraft(w, agent.user, { markup: 10 });
  await submitForReview(agent.user, id);
  await approveQuotation(manager.user, id);
  await agentConfirmWithGuests(agent.user, id);
  return id;
}

async function converted(): Promise<number> {
  const id = await agentConfirmed();
  await convertToReservation(manager.user, id, guests);
  return id;
}

async function confirmedBooking(): Promise<number> {
  const id = await converted();
  await assignResources(manager.user, id, { vehicleId: fleet.car1, driverId: fleet.driver1 });
  await confirmReservation(manager.user, id);
  return id;
}

describe("what each office role may see (ADR 0040)", () => {
  it("sees every quotation that has been submitted, never a draft", async () => {
    const draft = await completeDraft(w, agent.user, { markup: 10 });
    const submitted = await completeDraft(w, agent.user, { markup: 10 });
    await submitForReview(agent.user, submitted);
    const approved = await completeDraft(w, agent.user, { markup: 10 });
    await submitForReview(agent.user, approved);
    await approveQuotation(manager.user, approved);

    for (const u of [reservation, transport, accounts]) {
      const ids = (await listQuotations(u.user)).items.map((q) => q.id).sort();
      expect(ids).toEqual([submitted, approved].sort());
      expect((await fails(getQuotation(u.user, draft))).code).toBe("not_found");
      expect((await getQuotation(u.user, submitted)).id).toBe(submitted);
    }
  });

  it("cannot change a quotation or review one", async () => {
    const id = await completeDraft(w, agent.user, { markup: 10 });
    await submitForReview(agent.user, id);
    for (const u of [reservation, transport, accounts]) {
      const q = await getQuotation(u.user, id);
      expect(q.can).toMatchObject({ edit: false, review: false, cancel: false, agentConfirm: false, finalize: false });
    }
  });

  it("sees the prices when it is Reservation or Accounts, never Transport", async () => {
    const id = await agentConfirmed();
    const real = (await getQuotation(manager.user, id)).priced.totalCents;
    expect(real).toBeGreaterThan(0);

    for (const u of [reservation, accounts]) {
      const q = await getQuotation(u.user, id);
      expect(q.seePrices).toBe(true);
      expect(q.priced.totalCents).toBe(real);
      expect((await listQuotations(u.user)).items[0]!.totalCents).toBe(real);
    }

    const q = await getQuotation(transport.user, id);
    expect(q.seePrices).toBe(false);
    expect(q.priced.totalCents).toBe(0);
    expect(q.priced.costCents).toBe(0);
    expect(q.priced.lines.every((l) => l.sellCents === 0 && l.costCents === 0 && l.unitCents === 0)).toBe(true);
    expect(q.misc).toEqual([]);
    expect((await listQuotations(transport.user)).items[0]!.totalCents).toBeNull();
  });
});

describe("Reservation: guests and hotels, not vehicles or money (ADR 0040)", () => {
  it("saves the guest details and the hotel confirmations, and makes the hotel vouchers; the rest is a Manager's", async () => {
    const id = await converted();
    await saveGuestDetails(reservation.user, id, { ...guests, requests: "A quiet room" }); // while the booking is Converted
    await assignResources(manager.user, id, { vehicleId: fleet.car1, driverId: fleet.driver1 });
    await confirmReservation(manager.user, id);
    const b = (await getBooking(reservation.user, id)).booking!;
    expect(b.can).toMatchObject({ hotels: true, hotelVouchers: true, assign: false, confirm: false, advance: false, cancel: false, settle: false, creditNote: false, flights: false });

    await saveHotelConfirmation(reservation.user, id, 0, { hotelContact: "Kamal", confirmedOn: "2027-01-02" });
    expect((await getBooking(reservation.user, id)).booking!.hotels[0]!.confirmation).toMatchObject({ hotelContact: "Kamal" });
    expect(await reissueDocuments(reservation.user, id, "Hotels booked")).toEqual({ issued: 2 });

    expect((await fails(assignResources(reservation.user, id, { vehicleId: fleet.car1, driverId: fleet.driver1 }))).code).toBe("forbidden");
    expect((await fails(createCreditNote(reservation.user, id, { amount: "5", reason: "Refund" }))).code).toBe("forbidden");
    expect((await fails(setSettled(reservation.user, id, true))).code).toBe("forbidden");
    expect((await fails(reissueInvoice(reservation.user, id, "Anything"))).code).toBe("forbidden");
    expect((await fails(advanceReservation(reservation.user, id, "IN_PROGRESS"))).code).toBe("forbidden");
    expect((await fails(cancelReservation(reservation.user, id, "No longer needed"))).code).toBe("forbidden");
    expect(await getInvoicePdf(reservation.user, id)).toBeNull();
  });

  it("cannot convert or confirm a booking", async () => {
    const id = await agentConfirmed();
    expect((await fails(convertToReservation(reservation.user, id, guests))).code).toBe("forbidden");
    await convertToReservation(manager.user, id, guests);
    await assignResources(manager.user, id, { vehicleId: fleet.car1, driverId: fleet.driver1 });
    expect((await fails(confirmReservation(reservation.user, id))).code).toBe("forbidden");
  });

  it("does not see the booking's vehicle clashes or free vehicles", async () => {
    const id = await converted();
    const b = (await getBooking(reservation.user, id)).booking!;
    expect(b.freeVehicles).toEqual([]);
    expect(b.freeDrivers).toEqual([]);
    expect((await fails(acceptClash(reservation.user, id, "vehicle:1", "Agreed with the driver"))).code).toBe("forbidden");
  });
});

describe("Transport: the vehicle and the driver, not the prices or the paperwork (ADR 0040)", () => {
  it("allocates the vehicle and the driver and makes the service vouchers", async () => {
    const id = await converted();
    const b = (await getBooking(transport.user, id)).booking!;
    expect(b.can).toMatchObject({ assign: true, hotels: false, hotelVouchers: false, confirm: false, settle: false, creditNote: false });
    expect(b.freeVehicles.length).toBeGreaterThan(0);
    expect(b.invoice).toBeNull();

    await assignResources(transport.user, id, { vehicleId: fleet.car1, driverId: fleet.driver1 });
    await confirmReservation(manager.user, id);
    expect(await reissueDocuments(transport.user, id, "Driver changed")).toEqual({ issued: 3 });
  });

  it("cannot save guest details, hotel confirmations, invoices or confirm the tour", async () => {
    const id = await confirmedBooking();
    expect((await fails(saveGuestDetails(transport.user, id, guests))).code).toBe("forbidden");
    expect((await fails(saveHotelConfirmation(transport.user, id, 0, { hotelContact: "Kamal", confirmedOn: "2027-01-02" }))).code).toBe("forbidden");
    expect((await fails(createCreditNote(transport.user, id, { amount: "5", reason: "Refund" }))).code).toBe("forbidden");
    expect((await fails(setSettled(transport.user, id, true))).code).toBe("forbidden");
    expect(await getInvoicePdf(transport.user, id)).toBeNull();
  });
});

describe("Accounts: the money, not the trip (ADR 0040)", () => {
  it("reads and settles the invoice, and issues credit notes", async () => {
    const id = await confirmedBooking();
    const b = (await getBooking(accounts.user, id)).booking!;
    expect(b.can).toMatchObject({ settle: true, creditNote: true, assign: false, hotels: false, hotelVouchers: false, confirm: false });
    expect(b.invoice).not.toBeNull();

    expect((await getInvoicePdf(accounts.user, id))!.bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect((await createCreditNote(accounts.user, id, { amount: "5", reason: "Entrance fee refunded" })).number).toBeTruthy();
    await setSettled(accounts.user, id, true);
    expect((await getBooking(accounts.user, id)).booking!.invoice!.settled).toBe(true);
  });

  it("cannot allocate vehicles, record hotels, or make documents", async () => {
    const id = await confirmedBooking();
    expect((await fails(assignResources(accounts.user, id, { vehicleId: fleet.car1, driverId: fleet.driver1 }))).code).toBe("forbidden");
    expect((await fails(saveHotelConfirmation(accounts.user, id, 0, { hotelContact: "Kamal", confirmedOn: "2027-01-02" }))).code).toBe("forbidden");
    expect((await fails(saveGuestDetails(accounts.user, id, guests))).code).toBe("forbidden");
    expect((await fails(reissueDocuments(accounts.user, id, "Nothing to do"))).code).toBe("forbidden");
    expect((await fails(cancelReservation(accounts.user, id, "No longer needed"))).code).toBe("forbidden");
  });
});

describe("the dashboards of the office roles (ADR 0040)", () => {
  const TODAY = "2027-01-05"; // the trip starts on the 10th: five days away

  it("Reservation: lists the hotels to confirm and the hotel vouchers to make", async () => {
    const id = await confirmedBooking();
    let d = await workDashboard(reservation.user, TODAY);
    expect(d.role).toBe("RESERVATION");
    expect(d.tiles.map((t) => [t.label, t.value])).toEqual([["Hotels to confirm", "1"], ["Vouchers to issue", "1"], ["Leaving soon", "1"], ["On tour now", "0"]]);
    expect(d.needs).toEqual([expect.objectContaining({ kind: "SOON", id, urgent: true, detail: "hotel confirmation missing (0 of 2); hotel vouchers not issued" })]);
    expect(d.timeline).toBeNull();
    // the list a tile opens has exactly the bookings the tile counts
    expect(d.tiles.slice(0, 2).map((t) => t.href)).toEqual(["/quotations?need=hotels", "/quotations?need=vouchers"]);
    expect(await bookingsNeeding(reservation.user, "hotels", TODAY)).toEqual([id]);
    expect(await bookingsNeeding(reservation.user, "vouchers", TODAY)).toEqual([id]);

    await saveHotelConfirmation(reservation.user, id, 0, { hotelContact: "Kamal", confirmedOn: "2027-01-02" });
    await saveHotelConfirmation(reservation.user, id, 1, { hotelContact: "Sunil", confirmedOn: "2027-01-02" });
    await reissueDocuments(reservation.user, id, "Hotels booked");
    d = await workDashboard(reservation.user, TODAY);
    expect(d.needs).toEqual([]);
    expect(d.tiles.map((t) => t.value)).toEqual(["0", "0", "1", "0"]);
    expect(await bookingsNeeding(reservation.user, "hotels", TODAY)).toEqual([]);
    expect(await bookingsNeeding(reservation.user, "vouchers", TODAY)).toEqual([]);
    expect(await bookingsNeeding(accounts.user, "hotels", TODAY)).toBeNull(); // Accounts has no such tiles
  });

  it("Transport: lists the bookings without a vehicle or a driver, with the vehicles timeline", async () => {
    const id = await converted();
    let d = await workDashboard(transport.user, TODAY);
    expect(d.role).toBe("TRANSPORT");
    expect(d.needs).toEqual([expect.objectContaining({ id, detail: "no vehicle chosen; no driver chosen" })]);
    expect(d.tiles.slice(0, 2).map((t) => t.value)).toEqual(["1", "1"]);
    expect(d.tiles.slice(0, 2).map((t) => t.href)).toEqual(["/quotations?need=vehicle", "/quotations?need=driver"]);
    expect(await bookingsNeeding(transport.user, "vehicle", TODAY)).toEqual([id]);
    expect(await bookingsNeeding(transport.user, "driver", TODAY)).toEqual([id]);
    expect(d.timeline).not.toBeNull();
    expect(d.fleet).not.toBeNull();

    await assignResources(transport.user, id, { vehicleId: fleet.car1, driverId: fleet.driver1 });
    d = await workDashboard(transport.user, TODAY);
    expect(d.needs).toEqual([]);
    expect(d.tiles.slice(0, 2).map((t) => t.value)).toEqual(["0", "0"]);
  });

  it("Accounts: lists the invoices not yet settled, net of credit notes", async () => {
    const id = await confirmedBooking();
    const total = (await getBooking(accounts.user, id)).booking!.invoice!.versions[0]!.totalCents;
    let d = await workDashboard(accounts.user, TODAY);
    expect(d.role).toBe("ACCOUNTS");
    expect(d.invoices).toEqual({ count: 1, cents: total });
    expect(d.needs).toEqual([expect.objectContaining({ id, kind: "TODO" })]);
    expect(d.departures).toEqual([]);

    await createCreditNote(accounts.user, id, { amount: "5", reason: "Entrance fee refunded" });
    expect((await workDashboard(accounts.user, TODAY)).invoices).toEqual({ count: 1, cents: total - 500 });
    await setSettled(accounts.user, id, true);
    d = await workDashboard(accounts.user, TODAY);
    expect(d.invoices).toEqual({ count: 0, cents: 0 });
    expect(d.needs).toEqual([]);
  });

  it("is not for an Agent", async () => {
    expect((await fails(workDashboard(agent.user, TODAY))).code).toBe("forbidden");
  });
});
