import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { makeUser, resetDatabase } from "@/test/db";
import { getDb, emailOutbox } from "@/modules/shared/server";
import * as md from "@/modules/masterdata/server";
import { listInbox, processEvents } from "@/modules/notification/server";
import { approveQuotation, submitForReview, updateFlightDetails } from "@/modules/quotation/server";
import { assignResources, cancelReservation, confirmReservation, convertToReservation, reissueDocuments, type GuestDetails } from "./server";
import { agentConfirmWithGuests } from "@/test/guests";

type TestUser = Awaited<ReturnType<typeof makeUser>>;
let w: World;
let manager: TestUser;
let agent: TestUser;
let reservation: TestUser;
let transport: TestUser;
let accounts: TestUser;
let admin: TestUser;
let fleet: { car1: number; driver1: number };

const guests: GuestDetails = {
  leadName: "John Smith",
  leadEmail: "john@example.test",
  leadPhone: "",
  requests: "",
  guests: [
    { name: "John Smith", nationality: "United Kingdom", kind: "ADULT" },
    { name: "Jane Smith", nationality: "United Kingdom", kind: "ADULT" },
  ],
};

beforeEach(async () => {
  await resetDatabase();
  w = await buildWorld();
  manager = await makeUser("MANAGER", { firstName: "Mala" });
  agent = await makeUser("AGENT", { firstName: "Asela" });
  admin = await makeUser("ADMIN", { firstName: "Hema" });
  const db = getDb();
  const [car] = await db.insert(md.vehicle).values({ registrationNo: "CAR-1", typeId: w.car.id, seatingCapacity: 3 }).returning();
  const [driver] = await db.insert(md.driver).values({ name: "Nimal", phone: "+94 77 000 1111", role: "DRIVER" }).returning();
  fleet = { car1: car!.id, driver1: driver!.id };
});

/** What is under this person's bell, oldest first, after the notification work has run. */
async function titles(u: TestUser): Promise<string[]> {
  await processEvents();
  return (await listInbox(u.user)).map((i) => i.title).reverse();
}

async function officeRoles() {
  reservation = await makeUser("RESERVATION", { firstName: "Ravi" });
  transport = await makeUser("TRANSPORT", { firstName: "Tharindu" });
  accounts = await makeUser("ACCOUNTS", { firstName: "Anusha" });
}

describe("who is told along the way (ADR 0041)", () => {
  it("each status change reaches the role that has to act, in the app and by email, and never the person who did it", async () => {
    await officeRoles();
    const id = await completeDraft(w, agent.user, { markup: 10 });
    const ref = (await titles(manager)).length; // nothing yet
    expect(ref).toBe(0);

    await submitForReview(agent.user, id);
    expect((await titles(manager))[0]).toMatch(/is waiting for review$/);
    expect(await titles(admin)).toEqual([]); // Head Office is the fallback only
    const reference = (await titles(manager))[0]!.split(" ")[0]!;

    await approveQuotation(manager.user, id);
    expect(await titles(agent)).toEqual([`${reference} is finalized`]);

    await agentConfirmWithGuests(agent.user, id);
    expect(await titles(manager)).toContain(`${reference} is confirmed by the Agent`);
    expect(await titles(agent)).toEqual([`${reference} is finalized`]); // not told of their own act

    await convertToReservation(manager.user, id, guests);
    expect(await titles(transport)).toEqual([`${reference}: allocate the vehicle and driver`]);
    expect(await titles(reservation)).toEqual([`${reference}: book the hotels`]);
    expect(await titles(accounts)).toEqual([]);
    expect(await titles(manager)).not.toContain(`${reference}: book the hotels`);

    await assignResources(transport.user, id, { vehicleId: fleet.car1, driverId: fleet.driver1 });
    expect(await titles(manager)).toContain(`${reference} has its vehicle and driver`);
    expect(await titles(transport)).toEqual([`${reference}: allocate the vehicle and driver`]); // not told of their own act

    await confirmReservation(manager.user, id);
    expect(await titles(agent)).toContain(`${reference} is confirmed`);
    expect(await titles(reservation)).toContain(`${reference} is confirmed: make the hotel vouchers`);
    expect(await titles(transport)).toContain(`${reference} is confirmed`);
    expect(await titles(accounts)).toEqual([`${reference} is confirmed: invoice issued`]);

    await reissueDocuments(reservation.user, id, "Hotels booked");
    expect(await titles(manager)).toContain(`${reference}: hotel vouchers made`);
    await reissueDocuments(reservation.user, id, "A hotel changed its phone");
    expect(await titles(manager)).toContain(`${reference}: hotel vouchers issued again`);

    await updateFlightDetails(manager.user, id, { arrivalFlight: "UL 504", arrivalTime: "11:15", departureFlight: "UL 505", departureTime: "20:15" });
    expect(await titles(transport)).toContain(`${reference}: the flights changed`);
    expect(await titles(reservation)).toContain(`${reference}: the flights changed`);

    await cancelReservation(manager.user, id, "The client changed plans");
    for (const u of [agent, reservation, transport, accounts]) expect(await titles(u)).toContain(`${reference} is cancelled`);
    expect(await titles(manager)).not.toContain(`${reference} is cancelled`); // the Manager cancelled it

    // every notification was also queued as an email, to that person
    const mails = await getDb().select().from(emailOutbox).where(eq(emailOutbox.toAddress, reservation.user.email));
    expect(mails.length).toBe((await titles(reservation)).length);
    expect(mails[0]!.bodyText).toContain("Hello Ravi,");
  });

  it("with nobody in a role, Head Office is told instead, so nothing is lost", async () => {
    const id = await completeDraft(w, agent.user, { markup: 10 });
    await submitForReview(agent.user, id);
    await approveQuotation(manager.user, id);
    await agentConfirmWithGuests(agent.user, id);
    await convertToReservation(manager.user, id, guests); // no Reservation, Transport or Accounts users exist
    const told = await titles(admin);
    expect(told.some((t) => t.endsWith(": allocate the vehicle and driver"))).toBe(true);
    expect(told.some((t) => t.endsWith(": book the hotels"))).toBe(true);
  });

  it("an account that is switched off is skipped, and the next person in the role is still told", async () => {
    await officeRoles();
    const second = await makeUser("TRANSPORT", { firstName: "Second" });
    await getDb().update((await import("@/modules/identity/server")).users).set({ active: false }).where(eq((await import("@/modules/identity/server")).users.id, transport.id));
    const id = await completeDraft(w, agent.user, { markup: 10 });
    await submitForReview(agent.user, id);
    await approveQuotation(manager.user, id);
    await agentConfirmWithGuests(agent.user, id);
    await convertToReservation(manager.user, id, guests);
    expect((await titles(second)).length).toBe(1);
    expect(await titles(admin)).toEqual([]); // someone holds the role, so no fallback
  });
});
