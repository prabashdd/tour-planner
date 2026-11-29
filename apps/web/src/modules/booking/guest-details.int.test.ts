import { beforeEach, describe, expect, it } from "vitest";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { guestsFor } from "@/test/guests";
import { makeUser, resetDatabase } from "@/test/db";
import { isDomainError } from "@/modules/shared";
import { agentConfirm, approveQuotation, getQuotation, submitForReview } from "@/modules/quotation/server";
import { convertToReservation, getBooking } from "./server";

let w: World;
let agent: Awaited<ReturnType<typeof makeUser>>;
let manager: Awaited<ReturnType<typeof makeUser>>;

async function fails(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (isDomainError(error)) return error;
    throw error;
  }
  throw new Error("expected the call to fail");
}

beforeEach(async () => {
  await resetDatabase();
  w = await buildWorld();
  agent = await makeUser("AGENT");
  manager = await makeUser("MANAGER");
});

async function approved() {
  const id = await completeDraft(w, agent.user, { markup: 10 });
  await submitForReview(agent.user, id);
  await approveQuotation(manager.user, id);
  return id;
}

describe("the Agent gives the guest details when confirming (ADR 0059)", () => {
  it("cannot confirm without them, and nothing is confirmed by the attempt", async () => {
    const id = await approved();
    const e = await fails(agentConfirm(agent.user, id));
    expect(e.code).toBe("invalid");
    expect(e.message).toContain("guest details");
    expect(e.fieldErrors).toHaveProperty("leadName");
    const q = await getQuotation(agent.user, id);
    expect(q.status).toBe("FINALIZED");
    expect(q.guestDetails).toBeNull();
  });

  it("checks them like the Manager's conversion does: a way to reach the lead guest, a name for every traveller", async () => {
    const id = await approved();
    const good = await guestsFor(agent.user, id);
    expect((await fails(agentConfirm(agent.user, id, undefined, { ...good, leadEmail: "", leadPhone: "" }))).fieldErrors).toHaveProperty("leadEmail");
    expect((await fails(agentConfirm(agent.user, id, undefined, { ...good, leadEmail: "not an email" }))).fieldErrors).toHaveProperty("leadEmail");
    expect((await fails(agentConfirm(agent.user, id, undefined, { ...good, guests: good.guests.slice(1) }))).message).toContain("name each traveller");
    expect((await fails(agentConfirm(agent.user, id, undefined, { ...good, guests: good.guests.map((g, i) => (i === 0 ? { ...g, name: " " } : g)) }))).fieldErrors).toHaveProperty("guests.0.name");
    expect((await getQuotation(agent.user, id)).status).toBe("FINALIZED");
  });

  it("confirms with them, keeps them on the quotation, and the Manager converts from the same details", async () => {
    const id = await approved();
    const details = { ...(await guestsFor(agent.user, id)), leadName: "Mrs A. Perera", requests: "A quiet room" };
    await agentConfirm(agent.user, id, undefined, details);
    const q = await getQuotation(agent.user, id);
    expect(q.status).toBe("AGENT_CONFIRMED");
    expect(q.guestDetails).toMatchObject({ leadName: "Mrs A. Perera", leadEmail: "lead@example.test", requests: "A quiet room" });
    expect(q.guestDetails!.guests.map((g) => g.name)).toEqual(details.guests.map((g) => g.name));
    // the conversion stays the Manager's, and starts from what the Agent gave
    await convertToReservation(manager.user, id, q.guestDetails!);
    const booking = await getBooking(manager.user, id);
    expect(booking.booking?.lead.name).toBe("Mrs A. Perera");
    expect(booking.booking?.guests.map((g) => g.name)).toEqual(details.guests.map((g) => g.name));
  });

  it("an Agent still cannot convert", async () => {
    const id = await approved();
    await agentConfirm(agent.user, id, undefined, await guestsFor(agent.user, id));
    const q = await getQuotation(agent.user, id);
    expect((await fails(convertToReservation(agent.user, id, q.guestDetails!))).code).toBe("forbidden");
  });
});
