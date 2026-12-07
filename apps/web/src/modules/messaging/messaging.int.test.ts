import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { makeUser, resetDatabase } from "@/test/db";
import { users } from "@/modules/identity/server";
import { getDb } from "@/modules/shared/server";
import { MAX_MESSAGE_LENGTH } from "./index";
import { purgeOldMessages, sendMessage, snapshot, unreadTotal } from "./server";

let manager: Awaited<ReturnType<typeof makeUser>>;
let accounts: Awaited<ReturnType<typeof makeUser>>;
let admin: Awaited<ReturnType<typeof makeUser>>;
let agent: Awaited<ReturnType<typeof makeUser>>;

beforeEach(async () => {
  await resetDatabase();
  manager = await makeUser("MANAGER", { firstName: "Mala", lastName: "Manager" });
  accounts = await makeUser("ACCOUNTS", { firstName: "Asha", lastName: "Accounts" });
  admin = await makeUser("ADMIN", { firstName: "Head", lastName: "Office" });
  agent = await makeUser("AGENT");
});

describe("messaging: person to person text between office staff (ADR 0081)", () => {
  it("delivers a message, counts it as unread, and marks it read when the conversation is opened", async () => {
    await sendMessage(manager.user, accounts.id, "  Is the invoice ready?  ");
    expect(await unreadTotal(accounts.user)).toBe(1);
    expect(await unreadTotal(manager.user)).toBe(0);

    const before = await snapshot(accounts.user);
    expect(before.unread).toBe(1);
    expect(before.conversations[0]).toMatchObject({ unread: 1, canReply: true, with: { name: "Mala Manager", roleLabel: "Manager" }, last: { body: "Is the invoice ready?", mine: false } });

    const opened = await snapshot(accounts.user, { withId: manager.id });
    expect(opened.thread?.messages).toMatchObject([{ body: "Is the invoice ready?", mine: false }]);
    expect(opened.unread).toBe(0);

    // the sender now sees it as seen
    const seen = await snapshot(manager.user, { withId: accounts.id });
    expect(seen.thread?.messages[0]).toMatchObject({ mine: true, seen: true });
  });

  it("offers every other eligible person and never Agents or oneself", async () => {
    const result = await snapshot(manager.user);
    expect(result.people.map((p) => p.name).sort()).toEqual(["Asha Accounts", "Head Office"]);
  });

  it("is closed to Agents, who can neither read nor send, and nobody can write to an Agent", async () => {
    await expect(snapshot(agent.user)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(sendMessage(agent.user, manager.id, "hello")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(sendMessage(manager.user, agent.id, "hello")).rejects.toMatchObject({ code: "NOT_ELIGIBLE" });
  });

  it("rejects an empty message, one that is too long, and one to oneself", async () => {
    await expect(sendMessage(manager.user, accounts.id, "   ")).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(sendMessage(manager.user, accounts.id, "x".repeat(MAX_MESSAGE_LENGTH + 1))).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(sendMessage(manager.user, manager.id, "me")).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(sendMessage(manager.user, "not-an-id", "hi")).rejects.toMatchObject({ code: "VALIDATION" });
    expect((await snapshot(manager.user)).conversations).toEqual([]);
  });

  it("keeps a conversation private: Head Office sees none of a chat it is not in, and a partner id is only a filter", async () => {
    await sendMessage(manager.user, accounts.id, "private");
    const adminView = await snapshot(admin.user);
    expect(adminView.conversations).toEqual([]);
    expect(adminView.unread).toBe(0);
    // asking for the manager's conversation with accounts as Head Office finds only Head Office's own (empty) chat with the manager
    const asked = await snapshot(admin.user, { withId: manager.id });
    expect(asked.thread?.messages).toEqual([]);
    const asked2 = await snapshot(admin.user, { withId: accounts.id });
    expect(asked2.thread?.messages).toEqual([]);
  });

  it("forgets messages after a week: reads ignore them at once and the purge deletes them", async () => {
    await sendMessage(manager.user, accounts.id, "old news");
    await getDb().execute(sql`update messaging.message set created_at = now() - interval '8 days'`);
    await sendMessage(manager.user, accounts.id, "fresh");
    // sending already purged the old one, so make one again to test the read filter on its own
    await getDb().execute(sql`insert into messaging.message (sender_id, recipient_id, body, created_at) values (${manager.id}, ${accounts.id}, 'stale', now() - interval '8 days')`);
    expect(await unreadTotal(accounts.user)).toBe(1); // the stale one is not counted
    const view = await snapshot(accounts.user, { withId: manager.id });
    expect(view.thread?.messages.map((m) => m.body)).toEqual(["fresh"]);
    expect(await purgeOldMessages()).toBe(1);
  });

  it("when a person loses access, the other can still read the chat but not reply", async () => {
    await sendMessage(manager.user, accounts.id, "before");
    await sendMessage(accounts.user, manager.id, "reply");
    await getDb().update(users).set({ active: false }).where(eq(users.id, accounts.id));

    const view = await snapshot(manager.user, { withId: accounts.id });
    expect(view.thread).toMatchObject({ canReply: false, messages: [{ body: "before" }, { body: "reply" }] });
    expect(view.conversations[0]).toMatchObject({ canReply: false });
    expect(view.people.map((p) => p.name)).toEqual(["Head Office"]);
    await expect(sendMessage(manager.user, accounts.id, "still there?")).rejects.toMatchObject({ code: "NOT_ELIGIBLE" });
  });

  it("slows someone who sends too fast", async () => {
    for (let i = 0; i < 60; i++) await sendMessage(manager.user, accounts.id, `m${i}`);
    await expect(sendMessage(manager.user, accounts.id, "one more")).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });
});
