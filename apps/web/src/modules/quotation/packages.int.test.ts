import { beforeEach, describe, expect, it } from "vitest";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { makeUser, resetDatabase } from "@/test/db";
import { isDomainError } from "@/modules/shared";
import { applyPackage, createQuotation, deletePackage, getQuotation, listPackages, savePackage } from "./server";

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

describe("My Packages (FR-15)", () => {
  it("FR-15.1: a completed plan is saved without anything about the client", async () => {
    const id = await completeDraft(w, agent.user);
    const { id: packageId } = await savePackage(agent.user, id, { name: "Cultural triangle, 4 nights", description: "Kandy and Sigiriya" });
    const [pkg] = await listPackages(agent.user);
    expect(pkg).toMatchObject({ id: packageId, name: "Cultural triangle, 4 nights", mine: true, shared: false, nights: 4, tripType: "ROUND_TOUR", guests: { adults: 2, kids: 0, infants: 0 } });
    expect(pkg!.destinationIds).toEqual([w.kandy.id, w.sigiriya.id]);
  });

  it("only a completed plan, by someone who may see it and manage packages", async () => {
    const { id: draft } = await createQuotation(agent.user);
    expect((await fails(savePackage(agent.user, draft, { name: "Half a plan" }))).code).toBe("state");
    const id = await completeDraft(w, agent.user);
    expect((await fails(savePackage(agent.user, id, { name: " " }))).fieldErrors).toHaveProperty("name");
    expect((await fails(savePackage(otherAgent.user, id, { name: "Not mine" }))).code).toBe("not_found");
    expect((await fails(savePackage(manager.user, id, { name: "Manager" }))).code).toBe("forbidden"); // packages are for Agents and Head Office
    expect((await fails(savePackage(agent.user, id, { name: "Shared", shared: true }))).code).toBe("forbidden"); // only Head Office shares
  });

  it("a package is private to its owner until Head Office shares it", async () => {
    const id = await completeDraft(w, agent.user);
    await savePackage(agent.user, id, { name: "Mine" });
    expect(await listPackages(otherAgent.user)).toEqual([]);
    const adminQuote = await completeDraft(w, admin.user);
    await savePackage(admin.user, adminQuote, { name: "For everyone", shared: true });
    expect((await listPackages(otherAgent.user)).map((p) => [p.name, p.mine, p.shared])).toEqual([["For everyone", false, true]]);
    expect((await listPackages(admin.user)).map((p) => p.name).sort()).toEqual(["For everyone", "Mine"]); // Head Office sees all
    expect((await listPackages(agent.user)).map((p) => p.name).sort()).toEqual(["For everyone", "Mine"]);
  });

  it("FR-15.2: it starts a new Draft for a different client, with every date moved to the new start", async () => {
    const id = await completeDraft(w, agent.user);
    const source = await getQuotation(agent.user, id);
    const { id: packageId } = await savePackage(agent.user, id, { name: "Cultural triangle" });

    const created = await applyPackage(agent.user, packageId, "2027-03-01");
    const q = await getQuotation(agent.user, created.id);
    expect(q.status).toBe("DRAFT");
    expect(q.id).not.toBe(id);
    expect(q.plan).toMatchObject({ clientName: "", notes: "", nationality: null, startDate: "2027-03-01", endDate: "2027-03-05", adults: 2 });
    expect(q.plan.destinations).toEqual(source.plan.destinations);
    expect(q.plan.stays.map((s) => [s.position, s.propertyId, s.roomId])).toEqual(source.plan.stays.map((s) => [s.position, s.propertyId, s.roomId]));
    // the activity was on the second day of the trip (11 Jan -> 2 Mar)
    expect(q.plan.activities.map((a) => a.date)).toEqual(["2027-03-02"]);
    expect(q.events.map((e) => e.kind)).toContain("FROM_PACKAGE");
    // the original is untouched
    expect((await getQuotation(agent.user, id)).plan.startDate).toBe("2027-01-10");
  });

  it("someone else's private package cannot be used, and the start date must be a date that has not passed", async () => {
    const id = await completeDraft(w, agent.user);
    const { id: packageId } = await savePackage(agent.user, id, { name: "Mine" });
    expect((await fails(applyPackage(otherAgent.user, packageId, "2027-03-01"))).code).toBe("not_found");
    expect((await fails(applyPackage(agent.user, packageId, "not a date"))).fieldErrors).toHaveProperty("startDate");
    expect((await fails(applyPackage(agent.user, packageId, "2020-01-01"))).fieldErrors).toHaveProperty("startDate");
  });

  it("only the owner (or Head Office) removes a package, and quotations made from it stay", async () => {
    const id = await completeDraft(w, agent.user);
    const { id: packageId } = await savePackage(agent.user, id, { name: "Temporary" });
    const used = await applyPackage(agent.user, packageId, "2027-03-01");
    expect((await fails(deletePackage(otherAgent.user, packageId))).code).toBe("not_found");
    await deletePackage(agent.user, packageId);
    expect(await listPackages(agent.user)).toEqual([]);
    expect((await getQuotation(agent.user, used.id)).plan.startDate).toBe("2027-03-01");
    expect((await fails(deletePackage(agent.user, packageId))).code).toBe("not_found");
  });
});
