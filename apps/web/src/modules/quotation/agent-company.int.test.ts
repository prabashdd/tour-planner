import { beforeEach, describe, expect, it } from "vitest";
import { makeCompany, makeUser, resetDatabase } from "@/test/db";
import { isDomainError } from "@/modules/shared";
import { createQuotation, duplicateQuotation, getQuotation } from "./server";

async function fails(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (isDomainError(error)) return error;
    throw error;
  }
  throw new Error("expected the call to fail");
}

let manager: Awaited<ReturnType<typeof makeUser>>;
let admin: Awaited<ReturnType<typeof makeUser>>;
let agent: Awaited<ReturnType<typeof makeUser>>;

beforeEach(async () => {
  await resetDatabase();
  manager = await makeUser("MANAGER");
  admin = await makeUser("ADMIN");
  agent = await makeUser("AGENT");
});

describe("the Agent company of a quotation (ADR 0068)", () => {
  it("is chosen first by a Manager or Head Office user, and is the company shown on the quotation", async () => {
    const island = await makeCompany({ name: "Island Tours" });
    const e = await fails(createQuotation(manager.user));
    expect(e.fieldErrors).toHaveProperty("companyId");
    expect((await fails(createQuotation(admin.user, {}, { companyId: null }))).fieldErrors).toHaveProperty("companyId");
    const { id } = await createQuotation(manager.user, {}, { companyId: island.id });
    expect(await getQuotation(manager.user, id)).toMatchObject({ agentCompany: "Island Tours", agentCompanyId: island.id });
    const { id: byAdmin } = await createQuotation(admin.user, {}, { companyId: island.id });
    expect((await getQuotation(admin.user, byAdmin)).agentCompany).toBe("Island Tours");
  });

  it("must be a company that exists and is verified", async () => {
    const unverified = await makeCompany({ name: "New Company", verified: false });
    expect((await fails(createQuotation(manager.user, {}, { companyId: unverified.id }))).fieldErrors).toHaveProperty("companyId");
    expect((await fails(createQuotation(manager.user, {}, { companyId: "00000000-0000-4000-8000-000000000000" }))).fieldErrors).toHaveProperty("companyId");
  });

  it("is not asked of an Agent, whose own company is used, whatever is sent", async () => {
    const other = await makeCompany({ name: "Somebody Else" });
    const { id } = await createQuotation(agent.user);
    const q = await getQuotation(agent.user, id);
    expect(q.agentCompanyId).toBeNull();
    expect(q.agentCompany).toMatch(/^Company /);
    const { id: second } = await createQuotation(agent.user, {}, { companyId: other.id });
    expect((await getQuotation(agent.user, second)).agentCompanyId).toBeNull();
  });

  it("is kept in a Head Office or Manager copy of an Agent's quotation, and of their own", async () => {
    const { id } = await createQuotation(agent.user);
    const copy = await duplicateQuotation(admin.user, id); // a Draft is the Agent's own: Head Office can see it
    const q = await getQuotation(admin.user, copy.id);
    expect(q.agentCompany).toBe((await getQuotation(agent.user, id)).agentCompany);
    expect(q.agentCompanyId).not.toBeNull();
    const island = await makeCompany({ name: "Island Tours" });
    const { id: mine } = await createQuotation(manager.user, {}, { companyId: island.id });
    const again = await duplicateQuotation(manager.user, mine);
    expect((await getQuotation(manager.user, again.id)).agentCompany).toBe("Island Tours");
  });
});
