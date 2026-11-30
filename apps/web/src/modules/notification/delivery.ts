import { and, asc, eq, lt, notInArray } from "drizzle-orm";
import { getSecret, getSetting } from "@/modules/settings/server";
import { emailOutbox, getDb, getEnv } from "@/modules/shared/server";
import { MAX_ATTEMPTS, writeLog } from "./process";

type Fetch = typeof fetch;
type Env = Record<string, string | undefined>;

export type EmailMessage = {
  from: string;
  replyTo: string | null;
  to: string;
  subject: string;
  text: string;
  /** The outbox row's id: the provider ignores a repeat of the same key, so a retry never sends twice. */
  idempotencyKey: string;
};

export type SendResult = { ok: true; note: string } | { ok: false; error: string; retry: boolean };

/** The port: a way to send one email. */
export type EmailProvider = { name: string; send(message: EmailMessage): Promise<SendResult> };

/** Resend (https://resend.com). `baseUrl` is overridable for tests. */
export function resendProvider(apiKey: string, fetchImpl: Fetch = fetch, baseUrl = "https://api.resend.com"): EmailProvider {
  return {
    name: "Resend",
    async send(message) {
      let response: Response;
      try {
        response = await fetchImpl(`${baseUrl.replace(/\/+$/, "")}/emails`, {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": message.idempotencyKey },
          body: JSON.stringify({ from: message.from, to: [message.to], subject: message.subject, text: message.text, ...(message.replyTo ? { reply_to: message.replyTo } : {}) }),
          signal: AbortSignal.timeout(10_000),
          cache: "no-store",
        });
      } catch {
        return { ok: false, error: "Could not reach the email service.", retry: true };
      }
      if (response.ok) return { ok: true, note: "Sent through Resend." };
      // A 4xx other than "slow down" will not change on a retry; the rest might.
      const retry = response.status === 429 || response.status >= 500;
      let reason = `HTTP ${response.status}`;
      try {
        const body = (await response.json()) as { message?: string };
        if (typeof body.message === "string") reason += `: ${body.message.slice(0, 200)}`;
      } catch {
        /* no body */
      }
      return { ok: false, error: reason, retry };
    },
  };
}

/** Local development with no provider: nothing leaves the machine; the message is read in the Dev mailbox. */
const devProvider: EmailProvider = { name: "Dev mailbox", send: async () => ({ ok: true, note: "Left in the Dev mailbox (no email provider is set)." }) };

/**
 * Which provider sends, from the variables given (see `resolveProvider` for the Settings values). Resend when RESEND_API_KEY and
 * EMAIL_FROM_ADDRESS are both set; the Dev mailbox when running locally without them; otherwise none, and mail waits (the log page says so).
 */
export function pickProvider(env: Env = process.env, appEnv: string = getEnv().APP_ENV, fetchImpl: Fetch = fetch): EmailProvider | null {
  const key = env.RESEND_API_KEY?.trim();
  if (key && env.EMAIL_FROM_ADDRESS?.trim()) return resendProvider(key, fetchImpl, env.RESEND_BASE_URL?.trim() || undefined);
  return appEnv === "local" ? devProvider : null;
}

/** The address emails are sent from: what Head Office saved in Settings > Email service, else the EMAIL_FROM_ADDRESS variable. */
async function fromAddressOf(env: Env): Promise<string> {
  return ((await getSetting("email.from_address")) || env.EMAIL_FROM_ADDRESS || "").trim();
}

/**
 * The provider to use now (ADR 0072): the Resend key and sender address saved in Settings, each falling back to its environment
 * variable, so a key changed in Settings takes effect on the next run without a deploy.
 */
export async function resolveProvider(env: Env = process.env, appEnv: string = getEnv().APP_ENV, fetchImpl: Fetch = fetch): Promise<EmailProvider | null> {
  const apiKey = (await getSecret("email.resend_api_key", env)) ?? "";
  return pickProvider({ ...env, RESEND_API_KEY: apiKey, EMAIL_FROM_ADDRESS: await fromAddressOf(env) }, appEnv, fetchImpl);
}

function fromHeader(name: string, address: string): string {
  const clean = name.replace(/["<>\r\n]/g, "").trim() || "Serene Travels";
  return `${clean} <${address}>`;
}

export type DeliveryOutcome = { sent: number; failed: number; skipped: number; waiting: boolean };

/**
 * Send the emails that are waiting. Settings > Notifications decides: "Send emails" off skips everything (and says so in the
 * log); the sender name and reply-to go on each message. A message that fails is tried again on the next run, up to
 * MAX_ATTEMPTS times, then marked FAILED. Every end state is written to the log (FR-13.4).
 */
export async function deliverEmails(options: { limit?: number; env?: Env; provider?: EmailProvider | null } = {}): Promise<DeliveryOutcome> {
  const env = options.env ?? process.env;
  const limit = options.limit ?? 25;
  const provider = options.provider === undefined ? await resolveProvider(env) : options.provider;
  const fromAddress = await fromAddressOf(env);
  const db = getDb();
  const outcome: DeliveryOutcome = { sent: 0, failed: 0, skipped: 0, waiting: false };
  const emailsOn = await getSetting("notifications.email_enabled");
  const fromName = await getSetting("notifications.from_name");
  const replyTo = (await getSetting("notifications.reply_to")) || null;
  const touched: string[] = [];

  for (let i = 0; i < limit; i++) {
    if (emailsOn && !provider) {
      outcome.waiting = true;
      break;
    }
    const more = await db.transaction(async (tx) => {
      const [mail] = await tx
        .select()
        .from(emailOutbox)
        .where(and(eq(emailOutbox.status, "PENDING"), lt(emailOutbox.attempts, MAX_ATTEMPTS), touched.length ? notInArray(emailOutbox.id, touched) : undefined))
        .orderBy(asc(emailOutbox.createdAt))
        .limit(1)
        .for("update", { skipLocked: true });
      if (!mail) return false;
      touched.push(mail.id);
      const base = { channel: "EMAIL", kind: mail.kind, subject: mail.subject, contentRef: mail.ref, userId: mail.userId, address: mail.toAddress, eventId: mail.eventId };

      if (!emailsOn) {
        await tx.update(emailOutbox).set({ status: "SKIPPED", lastError: "Emails are switched off in Settings." }).where(eq(emailOutbox.id, mail.id));
        await writeLog(tx, { ...base, status: "SKIPPED", detail: "Emails are switched off in Settings > Notifications." });
        outcome.skipped++;
        return true;
      }
      const result = await provider!.send({ from: fromHeader(fromName, fromAddress), replyTo, to: mail.toAddress, subject: mail.subject, text: mail.bodyText, idempotencyKey: mail.id });
      if (result.ok) {
        await tx.update(emailOutbox).set({ status: "SENT", sentAt: new Date(), attempts: mail.attempts + 1, lastError: null }).where(eq(emailOutbox.id, mail.id));
        await writeLog(tx, { ...base, status: "SENT", detail: result.note });
        outcome.sent++;
        return true;
      }
      const attempts = mail.attempts + 1;
      const giveUp = !result.retry || attempts >= MAX_ATTEMPTS;
      await tx
        .update(emailOutbox)
        .set({ status: giveUp ? "FAILED" : "PENDING", attempts, lastError: result.error })
        .where(eq(emailOutbox.id, mail.id));
      if (giveUp) {
        await writeLog(tx, { ...base, status: "FAILED", detail: `${result.error} (after ${attempts} ${attempts === 1 ? "try" : "tries"})` });
        outcome.failed++;
      }
      return true;
    });
    if (!more) break;
  }
  return outcome;
}
