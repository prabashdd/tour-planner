import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { makeUser, resetDatabase } from "@/test/db";
import { users } from "@/modules/identity/server";
import { saveSettings } from "@/modules/settings/server";
import { domainEvent, emailOutbox, getDb, publishEvent, queueEmail } from "@/modules/shared/server";
import { deliverEmails, emailStatus, listInbox, listNotificationLog, markAllRead, openNotification, processEvents, resolveProvider, runNotificationWork, unreadCount, type EmailMessage, type EmailProvider } from "./server";
import { MAX_ATTEMPTS } from "./process";
import { inbox } from "./schema";

/** A provider that records what it is asked to send and answers as told. */
function fake(answer: (m: EmailMessage) => ReturnType<EmailProvider["send"]> = async () => ({ ok: true, note: "fake" })) {
  const sent: EmailMessage[] = [];
  const provider: EmailProvider = {
    name: "Fake",
    send: async (m) => {
      sent.push(m);
      return answer(m);
    },
  };
  return { provider, sent };
}

async function finalized(agentId: string, over: Record<string, unknown> = {}) {
  await publishEvent(getDb(), {
    type: "quotation.finalized",
    subjectType: "quotation",
    subjectId: "12",
    payload: { quotationId: 12, reference: "QT-2026-0012", agentId, clientName: "The Fernando family", totalCents: 241540, validUntil: "2026-12-05", by: "APPROVED", managerName: "Mala Manager", ...over },
  });
}

let agent: Awaited<ReturnType<typeof makeUser>>;
let other: Awaited<ReturnType<typeof makeUser>>;
let admin: Awaited<ReturnType<typeof makeUser>>;

beforeEach(async () => {
  await resetDatabase();
  agent = await makeUser("AGENT", { firstName: "Asela", email: "asela@example.test" });
  other = await makeUser("AGENT");
  admin = await makeUser("ADMIN");
});

describe("notification: events to inbox, email and log (FR-10.5, FR-13.1, FR-13.4)", () => {
  it("a Finalized event tells the Agent in the app, queues an email and logs both channels", async () => {
    await finalized(agent.id);
    expect(await processEvents()).toEqual({ handled: 1, failed: 0 });

    const inbox = await listInbox(agent.user);
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({ kind: "quotation.finalized", title: "QT-2026-0012 is finalized", link: "/quotations/12", read: false });
    expect(await unreadCount(agent.user)).toBe(1);

    const [mail] = await getDb().select().from(emailOutbox);
    expect(mail).toMatchObject({ toAddress: "asela@example.test", subject: "QT-2026-0012 is finalized", kind: "quotation.finalized", ref: "quotation:12", userId: agent.id, status: "PENDING" });
    expect(mail!.bodyText).toContain("Hello Asela,");
    expect(mail!.bodyText).toContain("http://localhost:3000/quotations/12");

    const logged = await listNotificationLog(admin.user);
    expect(logged.items.map((r) => [r.channel, r.status])).toEqual([["IN_APP", "SENT"]]);
    expect(logged.items[0]).toMatchObject({ userId: agent.id, contentRef: "quotation:12", kind: "quotation.finalized" });
  });

  it("a handled event is never handled twice", async () => {
    await finalized(agent.id);
    await processEvents();
    expect(await processEvents()).toEqual({ handled: 0, failed: 0 });
    expect(await listInbox(agent.user)).toHaveLength(1);
    expect(await getDb().select().from(emailOutbox)).toHaveLength(1);
    const [event] = await getDb().select().from(domainEvent);
    expect(event!.processedAt).not.toBeNull();
  });

  it("only the latest notification about a quotation is to be acted on; the older ones are read and lead nowhere (ADR 0042)", async () => {
    await finalized(agent.id); // quotation 12, first stage
    await processEvents();
    await publishEvent(getDb(), {
      type: "quotation.finalized",
      subjectType: "quotation",
      subjectId: "13",
      payload: { quotationId: 13, reference: "QT-2026-0013", agentId: agent.id, clientName: "Mr Perera", totalCents: 100000, validUntil: "2026-12-05", by: "APPROVED", managerName: "Mala Manager" },
    });
    await processEvents();
    await publishEvent(getDb(), {
      type: "quotation.returned",
      subjectType: "quotation",
      subjectId: "12",
      payload: { quotationId: 12, reference: "QT-2026-0012", agentId: agent.id, clientName: "The Fernando family", comment: "Raise the markup to 8%.", managerName: "Mala Manager" },
    }); // quotation 12, a later stage
    await processEvents();

    const items = await listInbox(agent.user); // newest first
    expect(items.map((i) => [i.title, i.current, i.read])).toEqual([
      ["QT-2026-0012 was returned to you", true, false], // the latest about 12: to act on
      ["QT-2026-0013 is finalized", true, false], // the only one about 13
      ["QT-2026-0012 is finalized", false, true], // replaced by the later one, so read and not actionable
    ]);
    expect(await unreadCount(agent.user)).toBe(2); // the badge counts only what can still be acted on

    const older = items[2]!;
    expect(await openNotification(agent.user, older.id)).toBe("/notifications"); // leads nowhere
    expect(await openNotification(agent.user, items[0]!.id)).toBe("/quotations/12");
    expect(await openNotification(agent.user, items[1]!.id)).toBe("/quotations/13");
    // another person's notifications about the same quotation are theirs: they are not replaced by this person's
    await finalized(other.id);
    await processEvents();
    expect((await listInbox(other.user)).map((i) => i.current)).toEqual([true]);
  });

  it("the bell counts only unread notifications that can still be acted on, even for rows made before the rule, and Mark all as read clears it", async () => {
    const hour = 3_600_000;
    const row = (title: string, link: string | null, ago: number) => ({ userId: agent.id, kind: "quotation.submitted", title, body: "", link, createdAt: new Date(Date.now() - ago * hour) });
    await getDb().insert(inbox).values([
      row("QT-5 waiting for review", "/quotations/5", 3), // replaced by the next two, never opened
      row("QT-5 confirmed by the Agent", "/quotations/5", 2), // replaced by the next one
      row("QT-5 has its vehicle and driver", "/quotations/5", 1), // the latest about 5: counts
      row("QT-6 waiting for review", "/quotations/6", 1), // the only one about 6: counts
      row("A message with no link", null, 1), // nothing to replace it: counts
    ]);
    expect(await unreadCount(agent.user)).toBe(3);
    expect(await unreadCount(other.user)).toBe(0); // someone else's bell is their own

    await markAllRead(agent.user);
    expect(await unreadCount(agent.user)).toBe(0);
  });

  it("two runs at the same time still produce one notification", async () => {
    await finalized(agent.id);
    await Promise.all([processEvents(), processEvents(), processEvents()]);
    expect(await listInbox(agent.user)).toHaveLength(1);
    expect(await getDb().select().from(emailOutbox)).toHaveLength(1);
  });

  it("sends the queued email through the provider with the sender name and reply-to from Settings, then logs it", async () => {
    await saveSettings(admin.id, [{ key: "notifications.from_name", value: "Serene Travels Reservations", version: 0 }, { key: "notifications.reply_to", value: "info@example.test", version: 0 }]);
    await finalized(agent.id);
    await processEvents();
    const f = fake();
    const out = await deliverEmails({ provider: f.provider, env: { EMAIL_FROM_ADDRESS: "noreply@example.test" } });
    expect(out).toMatchObject({ sent: 1, failed: 0, skipped: 0 });
    expect(f.sent[0]).toMatchObject({ from: "Serene Travels Reservations <noreply@example.test>", replyTo: "info@example.test", to: "asela@example.test", subject: "QT-2026-0012 is finalized" });
    const [mail] = await getDb().select().from(emailOutbox);
    expect(mail).toMatchObject({ status: "SENT", attempts: 1 });
    expect(f.sent[0]!.idempotencyKey).toBe(mail!.id);
    const logged = await listNotificationLog(admin.user, { channel: "EMAIL" });
    expect(logged.items).toHaveLength(1);
    expect(logged.items[0]).toMatchObject({ status: "SENT", address: "asela@example.test", userId: agent.id, contentRef: "quotation:12" });
    // delivering again sends nothing more
    expect((await deliverEmails({ provider: f.provider })).sent).toBe(0);
    expect(f.sent).toHaveLength(1);
  });

  it("uses the Resend key and sender address saved in Settings, which win over the environment (ADR 0072)", async () => {
    const env = { SETTINGS_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"), RESEND_API_KEY: "re_from_env", EMAIL_FROM_ADDRESS: "env@example.test" };
    await saveSettings(admin.id, [{ key: "email.resend_api_key", value: "re_saved_key_0001", version: 0 }, { key: "email.from_address", value: "office@example.test", version: 0 }], env);
    const requests: { auth: string | null; from: string }[] = [];
    const impl = (async (_url: unknown, init?: RequestInit) => {
      requests.push({ auth: new Headers(init?.headers).get("authorization"), from: JSON.parse(String(init?.body)).from });
      return Response.json({ id: "x" });
    }) as typeof fetch;
    const provider = await resolveProvider(env, "production", impl);
    expect(provider?.name).toBe("Resend");
    await finalized(agent.id);
    await processEvents();
    expect(await deliverEmails({ provider, env })).toMatchObject({ sent: 1 });
    expect(requests[0]).toEqual({ auth: "Bearer re_saved_key_0001", from: "Serene Travels <office@example.test>" });
    // with nothing saved the environment variables are used, and with neither there is no provider
    await resetDatabase();
    expect(await resolveProvider(env, "production")).not.toBeNull();
    expect(await resolveProvider({ SETTINGS_ENCRYPTION_KEY: env.SETTINGS_ENCRYPTION_KEY }, "production")).toBeNull();
  });

  it("with Send emails off nothing is sent, and the log says why", async () => {
    await saveSettings(admin.id, [{ key: "notifications.email_enabled", value: false, version: 0 }]);
    await finalized(agent.id);
    await processEvents();
    const f = fake();
    expect(await deliverEmails({ provider: f.provider })).toMatchObject({ sent: 0, skipped: 1 });
    expect(f.sent).toEqual([]);
    const [mail] = await getDb().select().from(emailOutbox);
    expect(mail!.status).toBe("SKIPPED");
    const row = (await listNotificationLog(admin.user, { channel: "EMAIL" })).items[0]!;
    expect(row).toMatchObject({ status: "SKIPPED" });
    expect(row.detail).toContain("switched off");
    // the in-app notification does not depend on that switch
    expect(await listInbox(agent.user)).toHaveLength(1);
  });

  it("a temporary failure is retried on the next run; a final one is marked FAILED and logged", async () => {
    await finalized(agent.id);
    await processEvents();
    const down = fake(async () => ({ ok: false, error: "HTTP 503", retry: true }));
    for (let n = 1; n < MAX_ATTEMPTS; n++) {
      expect((await deliverEmails({ provider: down.provider })).failed).toBe(0);
      const [mail] = await getDb().select().from(emailOutbox);
      expect(mail).toMatchObject({ status: "PENDING", attempts: n, lastError: "HTTP 503" });
    }
    expect((await deliverEmails({ provider: down.provider })).failed).toBe(1);
    const [mail] = await getDb().select().from(emailOutbox);
    expect(mail).toMatchObject({ status: "FAILED", attempts: MAX_ATTEMPTS });
    const row = (await listNotificationLog(admin.user, { status: "FAILED" })).items[0]!;
    expect(row.detail).toContain("HTTP 503");
    expect(row.detail).toContain(`after ${MAX_ATTEMPTS} tries`);
    // a failed message is not retried again
    expect((await deliverEmails({ provider: down.provider })).failed).toBe(0);
  });

  it("a rejection that retrying cannot fix fails at once", async () => {
    await finalized(agent.id);
    await processEvents();
    const rejected = fake(async () => ({ ok: false, error: "HTTP 422: The from domain is not verified.", retry: false }));
    expect((await deliverEmails({ provider: rejected.provider })).failed).toBe(1);
    expect((await getDb().select().from(emailOutbox))[0]).toMatchObject({ status: "FAILED", attempts: 1 });
  });

  it("with no provider (uat or production without a key) mail waits, and Head Office is told", async () => {
    await finalized(agent.id);
    await processEvents();
    expect(await deliverEmails({ provider: null })).toMatchObject({ sent: 0, waiting: true });
    expect((await getDb().select().from(emailOutbox))[0]!.status).toBe("PENDING");
    expect(await emailStatus(admin.user)).toMatchObject({ waiting: 1, failed: 0 });
  });

  it("password-reset mail goes through the same delivery and is logged too", async () => {
    await queueEmail(getDb(), { to: "asela@example.test", subject: "Reset your Serene Travels password", text: "link", kind: "auth.password_reset", userId: agent.id });
    const f = fake();
    expect((await deliverEmails({ provider: f.provider })).sent).toBe(1);
    expect((await listNotificationLog(admin.user)).items[0]).toMatchObject({ channel: "EMAIL", kind: "auth.password_reset", status: "SENT" });
  });

  it("a deactivated or missing recipient is skipped and logged, not emailed", async () => {
    await getDb().update(users).set({ active: false }).where(eq(users.id, agent.id));
    await finalized(agent.id);
    await finalized("22222222-2222-4222-8222-222222222222");
    await processEvents();
    expect(await getDb().select().from(emailOutbox)).toEqual([]);
    const rows = (await listNotificationLog(admin.user)).items;
    expect(rows.map((r) => [r.channel, r.status])).toEqual([["IN_APP", "SKIPPED"], ["IN_APP", "SKIPPED"]]);
    expect(await listInbox(agent.user)).toEqual([]);
  });

  it("an event nobody handles is marked done, and one that throws is retried and then left with its error", async () => {
    await publishEvent(getDb(), { type: "booking.made", subjectType: "booking", subjectId: "1", payload: {} });
    expect(await processEvents()).toEqual({ handled: 1, failed: 0 });
    expect(await listNotificationLog(admin.user)).toMatchObject({ total: 0 });

    // a handler failure: make the email queue refuse this recipient, so the handler throws part-way through
    await finalized(agent.id, { quotationId: 13 });
    await getDb().execute(sql`alter table shared.email_outbox add constraint no_mail check (to_address <> 'asela@example.test') not valid`);
    try {
      const out = await processEvents();
      expect(out).toEqual({ handled: 0, failed: 1 });
      const [event] = await getDb().select().from(domainEvent).where(eq(domainEvent.type, "quotation.finalized"));
      expect(event).toMatchObject({ attempts: 1, processedAt: null });
      expect(event!.lastError).toBeTruthy();
      // nothing half-done was kept: the failure rolled the whole event back
      expect(await listInbox(agent.user)).toEqual([]);
      expect(await getDb().select().from(emailOutbox)).toEqual([]);
    } finally {
      await getDb().execute(sql`alter table shared.email_outbox drop constraint no_mail`);
    }
    expect(await processEvents()).toEqual({ handled: 1, failed: 0 });
    expect(await listInbox(agent.user)).toHaveLength(1);
  });

  it("runNotificationWork does both steps in order", async () => {
    await finalized(agent.id);
    const out = await runNotificationWork();
    expect(out.events.handled).toBe(1);
    // local test environment: the Dev mailbox "provider" takes the email
    expect(out.emails.sent).toBe(1);
  });
});

describe("notification: the inbox is private to its owner", () => {
  it("shows, opens and marks read only the person's own notifications", async () => {
    await finalized(agent.id);
    await finalized(other.id, { quotationId: 14, reference: "QT-2026-0014" });
    await processEvents();
    const mine = (await listInbox(agent.user))[0]!;
    const theirs = (await listInbox(other.user))[0]!;
    expect(mine.title).toBe("QT-2026-0012 is finalized");
    expect(theirs.title).toBe("QT-2026-0014 is finalized");

    expect(await openNotification(agent.user, theirs.id)).toBeNull(); // someone else's: nothing happens
    expect((await listInbox(other.user))[0]!.read).toBe(false);
    expect(await openNotification(agent.user, mine.id)).toBe("/quotations/12");
    expect((await listInbox(agent.user))[0]!.read).toBe(true);
    expect(await unreadCount(agent.user)).toBe(0);
    expect(await openNotification(agent.user, mine.id)).toBe("/quotations/12"); // opening again still leads there
    expect(await openNotification(agent.user, "not-an-id")).toBeNull();

    await markAllRead(agent.user);
    expect(await unreadCount(other.user)).toBe(1); // another person's unread count is untouched
  });
});

describe("notification: the log is for Head Office", () => {
  it("refuses an Agent and filters for Head Office", async () => {
    await finalized(agent.id);
    await processEvents();
    await deliverEmails({ provider: fake().provider });
    await expect(listNotificationLog(agent.user)).rejects.toMatchObject({ code: "forbidden" });
    await expect(emailStatus(agent.user)).rejects.toMatchObject({ code: "forbidden" });
    expect((await listNotificationLog(admin.user)).total).toBe(2);
    expect((await listNotificationLog(admin.user, { channel: "EMAIL" })).total).toBe(1);
    expect((await listNotificationLog(admin.user, { status: "FAILED" })).total).toBe(0);
    expect((await listNotificationLog(admin.user, { channel: "bogus" })).total).toBe(2); // an unknown filter is ignored
  });
});
