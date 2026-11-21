import { formatUsd } from "@/modules/shared";

/** One notification to one person, as a handler describes it. The processor decides how to deliver it. */
export type Intent = {
  userId: string;
  /** Dotted name, shown in the log. */
  kind: string;
  /** Short line for the inbox and the email subject. */
  title: string;
  /** The inbox text. */
  body: string;
  /** A path inside the app. */
  link: string;
  /** What it is about, "<subject>:<id>". */
  ref: string;
  /** The email's plain text, greeting and signature included. */
  emailText: (firstName: string) => string;
};

export type EventRow = { type: string; subjectType: string; subjectId: string; payload: unknown };
export type Context = { appUrl: string; companyName: string };

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function shortDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${Number(m[3])} ${months[Number(m[2]) - 1]} ${m[1]}`;
}

function frame(ctx: Context, firstName: string, lines: string[], link: string): string {
  return [`Hello ${firstName},`, "", ...lines, "", `Open it here: ${ctx.appUrl}${link}`, "", ctx.companyName].join("\n");
}

/**
 * Who is told what for each kind of event (FR-10.5, FR-13.1). Returns nothing for an event it does not handle or one
 * whose payload is not usable, so a bad row is marked done rather than retried for ever.
 */
export function intentsFor(event: EventRow, ctx: Context): Intent[] {
  const p = (event.payload ?? {}) as Record<string, unknown>;
  const agentId = str(p.agentId);
  const quotationId = num(p.quotationId);
  const reference = str(p.reference);
  if (!agentId || quotationId === null || !reference) return [];
  const client = str(p.clientName);
  const about = client ? ` for ${client}` : "";
  const link = `/quotations/${quotationId}`;
  const ref = `quotation:${quotationId}`;
  const manager = str(p.managerName) || "Your Manager";

  if (event.type === "quotation.finalized") {
    const total = num(p.totalCents);
    const until = str(p.validUntil);
    const approvedBy = str(p.by) === "APPROVED" ? `${manager} approved it. ` : "";
    const facts = [total !== null ? `Total ${formatUsd(total)}.` : "", until ? `Valid until ${shortDate(until)}.` : ""].filter(Boolean).join(" ");
    const locked = "The itinerary and price are locked as presented to the client.";
    return [
      {
        userId: agentId,
        kind: event.type,
        title: `${reference} is finalized`,
        body: [`Finalized${about}.`, approvedBy.trim(), facts, locked].filter(Boolean).join(" "),
        link,
        ref,
        emailText: (first) => frame(ctx, first, [`Quotation ${reference}${about} is now Finalized. ${approvedBy}${locked}`, ...(facts ? [facts] : [])], link),
      },
    ];
  }

  if (event.type === "quotation.returned") {
    const comment = str(p.comment);
    return [
      {
        userId: agentId,
        kind: event.type,
        title: `${reference} was returned to you`,
        body: `${manager} returned it${about}${comment ? `: ${comment}` : "."}`,
        link,
        ref,
        emailText: (first) => frame(ctx, first, [`${manager} returned quotation ${reference}${about} to you for changes.`, ...(comment ? ["", `Comment: ${comment}`] : [])], link),
      },
    ];
  }
  return [];
}
