import { count, eq } from "drizzle-orm";
import { strFromU8, unzipSync } from "fflate";
import { beforeEach, describe, expect, it } from "vitest";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { makeUser, resetDatabase } from "@/test/db";
import { isDomainError } from "@/modules/shared";
import { getDb } from "@/modules/shared/server";
import * as md from "@/modules/masterdata/server";
import { approveQuotation, getQuotation, submitForReview } from "@/modules/quotation/server";
import { assignResources, confirmReservation, convertToReservation, getItineraryWord, reissueDocuments, type GuestDetails } from "./server";
import { document, reservation } from "./schema";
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
let hotelDesk: TestUser;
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
  manager = await makeUser("MANAGER");
  agent = await makeUser("AGENT");
  hotelDesk = await makeUser("RESERVATION");
  transport = await makeUser("TRANSPORT");
  accounts = await makeUser("ACCOUNTS");
  admin = await makeUser("ADMIN");
  const db = getDb();
  const [car] = await db.insert(md.vehicle).values({ registrationNo: "CAR-1", typeId: w.car.id, seatingCapacity: 3 }).returning();
  const [driver] = await db.insert(md.driver).values({ name: "Nimal", phone: "+94 77 000 1111", role: "DRIVER" }).returning();
  fleet = { car1: car!.id, driver1: driver!.id };
});

async function converted(): Promise<number> {
  const id = await completeDraft(w, agent.user, { markup: 10 });
  await submitForReview(agent.user, id);
  await approveQuotation(manager.user, id);
  await agentConfirmWithGuests(agent.user, id);
  await convertToReservation(manager.user, id, guests);
  return id;
}

async function confirmed(): Promise<number> {
  const id = await converted();
  await assignResources(manager.user, id, { vehicleId: fleet.car1, driverId: fleet.driver1 });
  await confirmReservation(manager.user, id);
  return id;
}

/** The text of the Word file's body, and the names of every part of the package. */
function unpack(bytes: Buffer) {
  const files = unzipSync(new Uint8Array(bytes));
  const xml = strFromU8(files["word/document.xml"]!);
  const text = xml.replace(/<w:tab\/>/g, "\t").replace(/<\/w:p>/g, "\n").replace(/<[^>]+>/g, "");
  return { names: Object.keys(files), xml, text, all: Object.values(files).map((f) => strFromU8(f)).join("\n") };
}

describe("the Itinerary as a Word file (ADR 0043)", () => {
  it("is a real Word package with the trip, the days and the hotels, and no price", async () => {
    const id = await confirmed();
    const q = await getQuotation(manager.user, id);
    const word = await getItineraryWord(manager.user, id);
    expect(word.filename).toBe(`${q.reference}-Itinerary-to-edit.docx`);
    expect(word.bytes.subarray(0, 2).toString()).toBe("PK"); // a zip, as a .docx is
    const { names, text, all } = unpack(word.bytes);
    expect(names).toEqual(expect.arrayContaining(["[Content_Types].xml", "word/document.xml"]));

    expect(text).toContain(q.reference);
    expect(text).toContain("Where you will be, day by day");
    expect(text).toContain("Hill Hotel");
    expect(text).toContain("Rock Hotel");
    expect(text).toContain("DAY 1 ·");
    expect(text).toContain("Where you stay");
    for (const d of q.itinerary) expect(text).toContain(d.title);

    // no price anywhere in the package: no currency sign, and none of the quotation's own amounts
    expect(all).not.toMatch(/[$€£]/);
    expect(all).not.toContain("USD");
    const total = (q.priced.totalCents / 100).toFixed(2);
    expect(all).not.toContain(total);
    expect(all).not.toContain(String(q.priced.totalCents));
  });

  it("carries the arrival and departure flights the Agent gave, and the lead guest's trip dates", async () => {
    const id = await confirmed();
    const { text } = unpack((await getItineraryWord(manager.user, id)).bytes);
    expect(text).toMatch(/ARRIVAL/);
    expect(text).toMatch(/DEPARTURE/);
    expect(text).toMatch(/\d{1,2} \w{3} \d{4} to \d{1,2} \w{3} \d{4}/);
  });

  it("is made fresh each time and never stored: no document or version is added", async () => {
    const id = await confirmed();
    const documents = async () => ((await getDb().select({ n: count() }).from(document))[0]?.n ?? -1);
    const before = await documents();
    await getItineraryWord(manager.user, id);
    await getItineraryWord(admin.user, id);
    expect(await documents()).toBe(before);
    expect((await getDb().select().from(reservation).where(eq(reservation.quotationId, id)))[0]).toBeDefined();
  });

  it("shows the booking as it is now: a hotel's new phone number is in the next file without issuing anything", async () => {
    const id = await confirmed();
    await getDb().update(md.property).set({ phone: "+94 81 999 0000" }).where(eq(md.property.id, w.rooms["Hill Hotel"]!.propertyId));
    expect(unpack((await getItineraryWord(manager.user, id)).bytes).text).toContain("+94 81 999 0000");
    await reissueDocuments(manager.user, id, "A hotel phone changed"); // the PDF record only changes when someone issues again
  });

  it("is for Managers and Head Office only", async () => {
    const id = await confirmed();
    await getItineraryWord(manager.user, id);
    await getItineraryWord(admin.user, id);
    for (const u of [agent, hotelDesk, transport, accounts]) expect((await fails(getItineraryWord(u.user, id))).code).toBe("forbidden");
  });

  it("waits until the booking is confirmed", async () => {
    const id = await converted();
    expect((await fails(getItineraryWord(manager.user, id))).code).toBe("state");
  });
});
