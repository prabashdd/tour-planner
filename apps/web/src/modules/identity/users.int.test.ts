import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { makeCompany, makeUser, resetDatabase } from "@/test/db";
import { isDomainError } from "@/modules/shared";
import { auditLog, emailOutbox, getDb } from "@/modules/shared/server";
import { createCompany, getCompany, listCompanies, listCompanyLookup, updateCompany, verifyCompany } from "./companies";
import { createSession, validateSession } from "./sessions";
import { users } from "./schema";
import {
  assignCompany,
  assignManager,
  changeUserRole,
  countPendingVerifications,
  createUser,
  getTeam,
  listManagers,
  listUsers,
  sendPasswordResetLink,
  setUserActive,
  updateOwnProfile,
  updateUserProfile,
} from "./users";

async function fails(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (isDomainError(error)) return error;
    throw error;
  }
  throw new Error("expected the call to fail");
}

const newUser = (over: Record<string, unknown> = {}) => ({
  firstName: "Kamal",
  lastName: "Silva",
  username: "kamal",
  email: "kamal@serene.test",
  password: "blue river 4 lantern",
  role: "MANAGER",
  ...over,
});

beforeEach(resetDatabase);

describe("who may administer users", () => {
  it("is Head Office only", async () => {
    const manager = await makeUser("MANAGER");
    const agent = await makeUser("AGENT");
    for (const actor of [manager.user, agent.user]) {
      expect((await fails(listUsers(actor))).code).toBe("FORBIDDEN");
      expect((await fails(createUser(actor, newUser()))).code).toBe("FORBIDDEN");
      expect((await fails(setUserActive(actor, agent.id, false))).code).toBe("FORBIDDEN");
      expect((await fails(listCompanies(actor))).code).toBe("FORBIDDEN");
      expect((await fails(createCompany(actor, { name: "X" }))).code).toBe("FORBIDDEN");
    }
  });
});

describe("creating users", () => {
  it("creates a verified Manager without a company", async () => {
    const admin = await makeUser("ADMIN");
    const created = await createUser(admin.user, newUser());
    expect(created).toMatchObject({ role: "MANAGER", verified: true, active: true, companyId: null });
    const audit = await getDb().select().from(auditLog).where(eq(auditLog.action, "user.created"));
    expect(audit).toHaveLength(1);
    expect(audit[0]!.actor).toBe(admin.id);
  });

  it("requires a company for an Agent and forbids one for Head Office and Managers", async () => {
    const admin = await makeUser("ADMIN");
    const co = await makeCompany();
    expect((await fails(createUser(admin.user, newUser({ role: "AGENT" })))).fieldErrors).toHaveProperty("companyId");
    expect((await fails(createUser(admin.user, newUser({ role: "MANAGER", companyId: co.id })))).fieldErrors).toHaveProperty("companyId");
    expect((await fails(createUser(admin.user, newUser({ role: "AGENT", companyId: "9b6a6a40-0000-4000-8000-000000000000" })))).fieldErrors).toHaveProperty("companyId");
    const agent = await createUser(admin.user, newUser({ role: "AGENT", companyId: co.id }));
    expect(agent.companyName).toBe(co.name);
  });

  it("refuses duplicates and weak passwords", async () => {
    const admin = await makeUser("ADMIN");
    await createUser(admin.user, newUser());
    expect((await fails(createUser(admin.user, newUser()))).fieldErrors).toMatchObject({ username: expect.any(String), email: expect.any(String) });
    expect((await fails(createUser(admin.user, newUser({ username: "other", email: "o@x.test", password: "short" })))).fieldErrors).toHaveProperty("password");
  });
});

describe("roles, managers and companies", () => {
  it("assigns a manager only to an Agent, and only a Manager can be assigned", async () => {
    const admin = await makeUser("ADMIN");
    const manager = await makeUser("MANAGER");
    const otherAgent = await makeUser("AGENT");
    const agent = await makeUser("AGENT");

    expect((await assignManager(admin.user, agent.id, manager.id)).managerName).toContain("MANAGER");
    expect((await fails(assignManager(admin.user, agent.id, otherAgent.id))).code).toBe("VALIDATION");
    expect((await fails(assignManager(admin.user, manager.id, manager.id))).code).toBe("VALIDATION");
    expect((await assignManager(admin.user, agent.id, null)).managerId).toBeNull();
  });

  it("assigns a company only to an Agent, and only an existing one", async () => {
    const admin = await makeUser("ADMIN");
    const manager = await makeUser("MANAGER");
    const agent = await makeUser("AGENT");
    const co = await makeCompany({ name: "New Home Tours" });
    expect((await assignCompany(admin.user, agent.id, co.id)).companyName).toBe("New Home Tours");
    expect((await fails(assignCompany(admin.user, manager.id, co.id))).code).toBe("VALIDATION");
    expect((await fails(assignCompany(admin.user, agent.id, "9b6a6a40-0000-4000-8000-000000000000"))).fieldErrors).toHaveProperty("companyId");
  });

  it("clears the manager and company when an Agent becomes a Manager, and releases a demoted Manager's team", async () => {
    const admin = await makeUser("ADMIN");
    const manager = await makeUser("MANAGER");
    const agent = await makeUser("AGENT");
    await assignManager(admin.user, agent.id, manager.id);

    const promoted = await changeUserRole(admin.user, agent.id, "MANAGER");
    expect(promoted).toMatchObject({ role: "MANAGER", managerId: null, companyId: null });

    const worker = await makeUser("AGENT");
    await assignManager(admin.user, worker.id, manager.id);
    await changeUserRole(admin.user, manager.id, "AGENT");
    const [after] = await getDb().select().from(users).where(eq(users.id, worker.id));
    expect(after!.managerId).toBeNull();
  });

  it("protects your own account", async () => {
    const admin = await makeUser("ADMIN");
    await makeUser("ADMIN"); // a second Head Office user exists, so only the 'yourself' rule can fire
    expect((await fails(setUserActive(admin.user, admin.id, false))).code).toBe("VALIDATION");
    expect((await fails(changeUserRole(admin.user, admin.id, "MANAGER"))).code).toBe("VALIDATION");
  });

  it("will not deactivate or demote the only active Head Office user, but will when another one is active", async () => {
    const onlyAdmin = await makeUser("ADMIN");
    const actor = (await makeUser("ADMIN", { active: false })).user; // an inactive admin does not count as a spare
    expect((await fails(setUserActive(actor, onlyAdmin.id, false))).code).toBe("VALIDATION");
    expect((await fails(changeUserRole(actor, onlyAdmin.id, "AGENT"))).code).toBe("VALIDATION");

    await makeUser("ADMIN"); // now there is another active Head Office user
    expect((await setUserActive(actor, onlyAdmin.id, false)).active).toBe(false);
  });
});

describe("deactivation", () => {
  it("signs the person out at once and lets them back in when reactivated", async () => {
    const admin = await makeUser("ADMIN");
    const agent = await makeUser("AGENT");
    const { token } = await createSession(getDb(), agent.id, {});
    expect(await validateSession(token)).not.toBeNull();

    expect((await setUserActive(admin.user, agent.id, false)).active).toBe(false);
    expect(await validateSession(token)).toBeNull();

    expect((await setUserActive(admin.user, agent.id, true)).active).toBe(true);
    const { token: again } = await createSession(getDb(), agent.id, {});
    expect(await validateSession(again)).not.toBeNull();
  });
});

describe("teams", () => {
  it("can be read by Head Office and by that Manager only", async () => {
    const admin = await makeUser("ADMIN");
    const manager = await makeUser("MANAGER");
    const rival = await makeUser("MANAGER");
    const agent = await makeUser("AGENT");
    await assignManager(admin.user, agent.id, manager.id);

    expect((await getTeam(admin.user, manager.id)).map((u) => u.id)).toEqual([agent.id]);
    expect((await getTeam(manager.user, manager.id)).map((u) => u.id)).toEqual([agent.id]);
    expect((await fails(getTeam(rival.user, manager.id))).code).toBe("FORBIDDEN");
    expect((await fails(getTeam(admin.user, agent.id))).code).toBe("VALIDATION"); // not a Manager
    expect((await listManagers(admin.user)).map((m) => m.id).sort()).toEqual([manager.id, rival.id].sort());
  });
});

describe("listing and profiles", () => {
  it("filters, searches (with % treated literally) and pages", async () => {
    const admin = await makeUser("ADMIN", { firstName: "Alice" });
    await makeUser("AGENT", { firstName: "Bob", lastName: "100%" });
    await makeUser("AGENT", { firstName: "Cara", verified: false });
    await makeUser("MANAGER", { firstName: "Dan" });

    expect((await listUsers(admin.user)).total).toBe(4);
    expect((await listUsers(admin.user, { role: "AGENT" })).total).toBe(2);
    expect((await listUsers(admin.user, { verified: false })).items.map((u) => u.firstName)).toEqual(["Cara"]);
    expect((await listUsers(admin.user, { q: "100%" })).items.map((u) => u.firstName)).toEqual(["Bob"]);
    expect((await listUsers(admin.user, { q: "%" })).total).toBe(1); // only the literal %
    const page = await listUsers(admin.user, { pageSize: 2, page: 2 });
    expect(page).toMatchObject({ total: 4, page: 2, pageSize: 2 });
    expect(page.items).toHaveLength(2);
  });

  it("lets people edit their own profile but not take someone else's email", async () => {
    const a = await makeUser("AGENT", { email: "a@serene.test" });
    const b = await makeUser("AGENT", { email: "b@serene.test" });
    await updateOwnProfile(a.user, { firstName: "Anna", lastName: "Fernando", email: "Anna@Serene.test", phone: "+94 77 123 4567" });
    const [row] = await getDb().select().from(users).where(eq(users.id, a.id));
    expect(row).toMatchObject({ firstName: "Anna", email: "anna@serene.test", phone: "+94 77 123 4567" });
    expect((await fails(updateOwnProfile(a.user, { firstName: "Anna", lastName: "F", email: "b@serene.test" }))).fieldErrors).toHaveProperty("email");
    expect(b.id).not.toBe(a.id);
  });

  it("lets Head Office edit anyone's profile", async () => {
    const admin = await makeUser("ADMIN");
    const agent = await makeUser("AGENT");
    const updated = await updateUserProfile(admin.user, agent.id, { firstName: "Renamed", lastName: "Person", email: "new@serene.test" });
    expect(updated).toMatchObject({ firstName: "Renamed", email: "new@serene.test" });
  });

  it("sends a password reset link on request", async () => {
    const admin = await makeUser("ADMIN");
    const agent = await makeUser("AGENT", { email: "agent@serene.test" });
    await sendPasswordResetLink(admin.user, agent.id);
    const mails = await getDb().select().from(emailOutbox);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ toAddress: "agent@serene.test", status: "PENDING" });
    expect(mails[0]!.bodyText).toContain("/reset-password?token=");
  });
});

describe("companies", () => {
  it("are created verified by Head Office, edited, verified, and listed for registration", async () => {
    const admin = await makeUser("ADMIN");
    const created = await createCompany(admin.user, { name: "Ceylon Trails", email: "Info@Ceylon.test", phone: "+94 11 222 3333" });
    expect(created).toMatchObject({ name: "Ceylon Trails", verified: true, email: "info@ceylon.test", agentCount: 0 });

    const updated = await updateCompany(admin.user, created.id, { name: "Ceylon Trails Ltd", address: "Colombo" });
    expect(updated).toMatchObject({ name: "Ceylon Trails Ltd", address: "Colombo", email: null });

    const pending = await makeCompany({ name: "Aardvark Travel", verified: false });
    expect((await listCompanyLookup()).map((c) => c.name)).toEqual(["Aardvark Travel", "Ceylon Trails Ltd"]); // alphabetical, unverified included
    expect((await listCompanies(admin.user, { verified: false })).items.map((c) => c.id)).toEqual([pending.id]);
    expect((await verifyCompany(admin.user, pending.id)).verified).toBe(true);
    expect((await fails(getCompany(admin.user, "9b6a6a40-0000-4000-8000-000000000000"))).code).toBe("NOT_FOUND");
    expect((await fails(createCompany(admin.user, { name: "  " }))).fieldErrors).toHaveProperty("name");
  });

  it("count the agents who work for them, and unverified ones show up as pending", async () => {
    const admin = await makeUser("ADMIN");
    const co = await makeCompany({ verified: false });
    await makeUser("AGENT", { companyId: co.id, verified: false });
    await makeUser("AGENT", { companyId: co.id });
    expect((await getCompany(admin.user, co.id)).agentCount).toBe(2);
    expect(await countPendingVerifications(admin.user)).toEqual({ users: 1, companies: 1 });
    expect(await countPendingVerifications((await makeUser("AGENT")).user)).toEqual({ users: 0, companies: 0 });
  });
});
