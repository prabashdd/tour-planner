import { formatUsd } from "@/modules/shared";

/**
 * A whole role to tell (ADR 0041): OPERATIONS is the Managers, the others are the role of that name. With nobody in the role, Head Office is told
 * instead; the person who caused the event is never told about their own action.
 */
export type Audience = "OPERATIONS" | "RESERVATION" | "TRANSPORT" | "ACCOUNTS";

/** One notification to one person (`userId`) or to a whole role (`audience`), as a handler describes it. The processor decides how to deliver it. */
export type Intent = {
  userId?: string;
  audience?: Audience;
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
    const until = str(p.validUntil);
    const approvedBy = str(p.by) === "APPROVED" ? `${manager} approved it. ` : "";
    // ADR 0073: the Agent is told it is final, not what it costs (they see the rate per person on the quotation)
    const facts = [until ? `Valid until ${shortDate(until)}.` : ""].filter(Boolean).join(" ");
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

  // ADR 0041: the status changes after the Agent's quotation is approved, told to the role that has to act, so nothing is missed.
  const kindOf = (suffix: string) => `quotation.${suffix}`;
  const to = (target: { userId: string } | { audience: Audience }, kind: string, title: string, body: string, more: string[] = []): Intent => ({
    ...target,
    kind,
    title,
    body,
    link,
    ref,
    emailText: (first) => frame(ctx, first, [body, ...more], link),
  });
  const trip = str(p.startDate) && str(p.endDate) ? ` (${shortDate(str(p.startDate))} to ${shortDate(str(p.endDate))})` : "";

  if (event.type === "quotation.submitted") {
    if (p.reviewRequired !== true) return []; // a Manager's own quotation needs no one else's review
    const total = num(p.totalCents);
    return [to({ audience: "OPERATIONS" }, kindOf("submitted"), `${reference} is waiting for review`, `Submitted${about}${total !== null ? `, total ${formatUsd(total)}` : ""}. Any Manager can review it.`)];
  }

  if (event.type === "quotation.moved") {
    const status = str(p.to);
    const needsTransport = p.needsTransport !== false;
    const kind = kindOf(status.toLowerCase());
    if (status === "AGENT_CONFIRMED") {
      return [to({ audience: "OPERATIONS" }, kind, `${reference} is confirmed by the Agent`, `The client accepted${about}${trip}. It is ready to convert to a reservation.`)];
    }
    if (status === "CONVERTED") {
      return [
        ...(needsTransport ? [to({ audience: "TRANSPORT" }, kind, `${reference}: allocate the vehicle and driver`, `Converted to a reservation${about}${trip}. Choose a vehicle and a driver that are free on these dates.`)] : []),
        to({ audience: "RESERVATION" }, kind, `${reference}: book the hotels`, `Converted to a reservation${about}${trip}. Book the hotels and record each hotel's confirmation.`),
      ];
    }
    if (status === "CONFIRMED") {
      return [
        to({ userId: agentId }, kind, `${reference} is confirmed`, `Your booking${about}${trip} is confirmed.`),
        to({ audience: "RESERVATION" }, kind, `${reference} is confirmed: make the hotel vouchers`, `The booking${about}${trip} is confirmed. Once the hotels are booked and their confirmations recorded, make the hotel vouchers.`),
        ...(needsTransport ? [to({ audience: "TRANSPORT" }, kind, `${reference} is confirmed`, `The booking${about}${trip} is confirmed with its vehicle and driver. The service vouchers are made.`)] : []),
        to({ audience: "ACCOUNTS" }, kind, `${reference} is confirmed: invoice issued`, `The booking${about}${trip} is confirmed and its invoice is issued. Follow it until it is settled.`),
      ];
    }
    if (status === "COMPLETED") {
      return [to({ audience: "ACCOUNTS" }, kind, `${reference}: the trip is completed`, `The trip${about}${trip} is completed. Make sure its invoice is settled.`)];
    }
    if (status === "CANCELLED") {
      const reason = str(p.comment);
      const what = `Cancelled${about}${trip}${reason ? `: ${reason}` : "."}`;
      return [
        to({ userId: agentId }, kind, `${reference} is cancelled`, what),
        to({ audience: "OPERATIONS" }, kind, `${reference} is cancelled`, what),
        to({ audience: "RESERVATION" }, kind, `${reference} is cancelled`, what, ["Release the hotels."]),
        ...(needsTransport ? [to({ audience: "TRANSPORT" }, kind, `${reference} is cancelled`, what, ["The vehicle and driver are free again."])] : []),
        to({ audience: "ACCOUNTS" }, kind, `${reference} is cancelled`, what, ["Check its invoice and any credit note."]),
      ];
    }
    return []; // In Progress: nothing to do for anyone
  }

  if (event.type === "quotation.flights_changed") {
    const flights = str(p.flights);
    const kind = kindOf("flights_changed");
    return [
      to({ audience: "TRANSPORT" }, kind, `${reference}: the flights changed`, `The flights${about} are now: ${flights}. Plan the airport transfers for the new times.`),
      to({ audience: "RESERVATION" }, kind, `${reference}: the flights changed`, `The flights${about} are now: ${flights}. Tell the hotels the new arrival time.`),
    ];
  }

  if (event.type === "booking.resources_ready") {
    const who = [str(p.vehicle) && `vehicle ${str(p.vehicle)}`, str(p.driver) && `driver ${str(p.driver)}`].filter(Boolean).join(" and ");
    return [to({ audience: "OPERATIONS" }, "booking.resources_ready", `${reference} has its vehicle and driver`, `Allocated${about}: ${who || "a vehicle and a driver"}. It is ready to be confirmed.`)];
  }

  if (event.type === "booking.hotel_vouchers_issued") {
    const again = p.again === true;
    return [to({ audience: "OPERATIONS" }, "booking.hotel_vouchers_issued", `${reference}: hotel vouchers ${again ? "issued again" : "made"}`, `The hotel vouchers${about} were ${again ? "issued again" : "made"}.`)];
  }
  return [];
}
