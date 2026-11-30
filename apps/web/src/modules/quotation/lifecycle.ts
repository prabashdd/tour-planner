import { eq } from "drizzle-orm";
import { hasPermission, PERMISSIONS, type SessionUser } from "@/modules/identity";
import { DomainError, zodFieldErrors } from "@/modules/shared";
import { audit, getDb, publishEvent, type Tx } from "@/modules/shared/server";
import { canView, forbidden, isOwner, notFound } from "./access";
import { checkGuestDetails, type GuestDetails, type GuestDetailsChecked } from "./guests";
import { effectiveFlights, flightInputSchema, flightProblems, toFlightDetails, type FlightDetails, type FlightInput } from "./flights";
import { planSchema, type Plan } from "./plan";
import type { PricedQuotation } from "./engine/types";
import { quotation, type QuotationStatus } from "./schema";
import { lockRow, recordEvent } from "./service";

/**
 * The moves after Finalized ("H/O confirmed", ADR 0027): the Agent confirms, then the booking module asks for the rest and this module allows
 * only the legal ones. Converted -> Confirmed needs the booking side to be complete; that is the booking module's rule, not this one's.
 */
export const LIFECYCLE_MOVES: Record<string, readonly QuotationStatus[]> = {
  FINALIZED: ["AGENT_CONFIRMED"],
  AGENT_CONFIRMED: ["CONVERTED"],
  CONVERTED: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["COMPLETED"],
};

export type MovedQuotation = {
  id: number;
  reference: string;
  agentId: string;
  /** ADR 0068: the company a Manager or Head Office user chose when they started it; null for an Agent's own. */
  agentCompanyId: string | null;
  managerId: string | null;
  clientName: string;
  status: QuotationStatus;
  plan: Plan;
  priced: PricedQuotation;
  startDate: string | null;
  endDate: string | null;
  /** The flights: entered at confirmation, else the plan's own (ADR 0035). */
  flights: FlightDetails;
};

/** What the label says for a move, as the quotation's history shows it. */
const EVENT: Partial<Record<QuotationStatus, string>> = {
  AGENT_CONFIRMED: "AGENT_CONFIRMED",
  CONVERTED: "CONVERTED",
  CONFIRMED: "CONFIRMED",
  IN_PROGRESS: "TRIP_STARTED",
  COMPLETED: "TRIP_COMPLETED",
  CANCELLED: "RESERVATION_CANCELLED",
};

/**
 * ADR 0027: the Agent who owns a quotation the reviewer has approved ("H/O confirmed") gives the final confirmation that the client accepted it.
 * Only then does the Manager convert it to a reservation. It has to happen within the quotation's validity.
 */
export async function agentConfirm(actor: SessionUser, id: number, flightInput?: FlightInput, guestInput?: GuestDetails): Promise<void> {
  await getDb().transaction(async (tx) => {
    const row = await lockRow(tx, id);
    if (!canView(actor, row)) throw notFound();
    if (!isOwner(actor, row) || !hasPermission(actor, PERMISSIONS.QUOTATION_CREATE)) throw forbidden();
    if (row.status !== "FINALIZED") throw new DomainError("state", "Only a quotation the Manager has approved can be confirmed.");
    const plan = planSchema.parse(row.plan);
    // refuses an expired quotation; if the details below are not complete the whole confirmation is rolled back
    await moveQuotation(tx, actor.id, id, "AGENT_CONFIRMED");
    // ADR 0035: the flights are asked for here. What the form sends wins; with none sent, the ones already on the plan count.
    // ADR 0059: so are the guest details. What the form sends wins; with none sent, the ones already kept count.
    const problems = new Map<string, string>();
    const messages: string[] = [];
    const note = (error: unknown) => {
      if (!(error instanceof DomainError)) throw error;
      messages.push(error.message);
      for (const [field, message] of Object.entries(error.fieldErrors ?? {})) problems.set(field, message);
    };
    let flights: FlightDetails | null = null;
    try {
      flights = flightInput ? parseFlights(flightInput) : effectiveFlights(plan, row.flightDetails);
      requireFlights(flights, plan.tripType);
    } catch (error) {
      note(error);
    }
    let guests: GuestDetailsChecked | null = null;
    try {
      const given = guestInput ?? row.guestDetails ?? null;
      if (!given) throw new DomainError("invalid", "Enter the guest details first: the lead guest, how to reach them, and every traveller's name.", { leadName: "Enter the lead guest's name" });
      guests = checkGuestDetails(given, plan);
    } catch (error) {
      note(error);
    }
    if (messages.length || !flights || !guests) throw new DomainError("invalid", messages.join(" "), Object.fromEntries(problems));
    await tx.update(quotation).set({ flightDetails: flights, guestDetails: guests }).where(eq(quotation.id, id));
    await audit(tx, { actor: actor.id, action: "quotation.flights_recorded", subjectType: "quotation", subjectId: String(id), detail: { ...flights } });
    await audit(tx, { actor: actor.id, action: "quotation.guest_details_recorded", subjectType: "quotation", subjectId: String(id), detail: { lead: guests.leadName, travellers: guests.guests.length } });
  });
}

function parseFlights(input: FlightInput): FlightDetails {
  const parsed = flightInputSchema.safeParse(input);
  if (!parsed.success) throw new DomainError("invalid", "Check the flight details.", zodFieldErrors(parsed.error));
  return toFlightDetails(parsed.data);
}

function requireFlights(flights: FlightDetails, tripType: Plan["tripType"]) {
  const problems = flightProblems(flights, tripType);
  if (Object.keys(problems).length) throw new DomainError("invalid", `Enter the flight details first: ${Object.values(problems).map((m) => m.replace(/^Enter the /, "")).join(", ")}.`, problems);
}

/**
 * ADR 0035: a Manager or Head Office corrects the flights from the Agent's confirmation until the trip is under way (a flight moved, say). The price and
 * the day plan stay as approved; the documents show the new flights when they are issued again.
 */
export async function updateFlightDetails(actor: SessionUser, id: number, flightInput: FlightInput): Promise<void> {
  if (!hasPermission(actor, PERMISSIONS.BOOKING_OPERATIONS)) throw forbidden();
  await getDb().transaction(async (tx) => {
    const row = await lockRow(tx, id);
    if (!canView(actor, row)) throw notFound();
    if (!["AGENT_CONFIRMED", "CONVERTED", "CONFIRMED", "IN_PROGRESS"].includes(row.status)) throw new DomainError("state", "The flights are corrected on a confirmed booking that is not yet completed.");
    const plan = planSchema.parse(row.plan);
    const flights = parseFlights(flightInput);
    requireFlights(flights, plan.tripType);
    await tx.update(quotation).set({ flightDetails: flights, updatedAt: new Date() }).where(eq(quotation.id, id));
    await recordEvent(tx, id, actor.id, "FLIGHTS_CHANGED");
    if (["CONVERTED", "CONFIRMED", "IN_PROGRESS"].includes(row.status)) {
      // ADR 0041: Transport (the airport transfers) and Reservation (the check-in) are told, once the booking is theirs
      const clock = (t: string | null) => t ?? "time not known";
      await publishEvent(tx, {
        type: "quotation.flights_changed",
        subjectType: "quotation",
        subjectId: String(id),
        payload: {
          quotationId: id,
          reference: row.reference,
          agentId: row.agentId,
          clientName: plan.clientName,
          actorId: actor.id,
          flights: `arrives ${clock(flights.arrivalTime)} (${flights.arrivalFlight || "flight not given"}); departs ${clock(flights.departureTime)} (${flights.departureFlight || "flight not given"})`,
        },
      });
    }
    await audit(tx, { actor: actor.id, action: "quotation.flights_changed", subjectType: "quotation", subjectId: String(id), detail: { ...flights } });
  });
}

/**
 * Move a quotation to its next status inside the caller's transaction. `actorId` is a user id, or "system:<job>" for the daily cron.
 * Who may ask is checked by the caller; whether the move is legal, and that a Finalized quotation has not expired, is checked here.
 */
export async function moveQuotation(tx: Tx, actorId: string, id: number, to: QuotationStatus, options: { comment?: string | null; today?: string } = {}): Promise<MovedQuotation> {
  const row = await lockRow(tx, id);
  const allowed = LIFECYCLE_MOVES[row.status] ?? [];
  if (!allowed.includes(to)) throw new DomainError("state", `A ${row.status.toLowerCase().replace("_", " ")} quotation cannot move to ${to.toLowerCase().replace("_", " ")}.`);
  const today = options.today ?? new Date().toISOString().slice(0, 10);
  if (row.status === "FINALIZED" && row.validUntil !== null && row.validUntil < today) {
    throw new DomainError("state", "This quotation has expired. Copy it into a new Draft to quote again at today's prices.");
  }
  const now = new Date();
  const comment = options.comment?.trim().slice(0, 500) || null;
  await tx
    .update(quotation)
    .set({ status: to, updatedAt: now, version: row.version + 1, ...(to === "CANCELLED" ? { cancelledAt: now, cancelReason: comment } : {}) })
    .where(eq(quotation.id, id));
  await recordEvent(tx, id, actorId, EVENT[to] ?? to, comment);
  await audit(tx, { actor: actorId, action: `quotation.${to.toLowerCase()}`, subjectType: "quotation", subjectId: String(id), detail: { from: row.status } });
  const plan = planSchema.parse(row.plan);
  // ADR 0041: the roles that have to act on the new status are told by the notification module (nothing to do when a trip merely starts)
  if (to !== "IN_PROGRESS") {
    await publishEvent(tx, {
      type: "quotation.moved",
      subjectType: "quotation",
      subjectId: String(id),
      payload: {
        quotationId: id,
        reference: row.reference,
        agentId: row.agentId,
        clientName: plan.clientName,
        actorId,
        from: row.status,
        to,
        comment,
        startDate: row.startDate,
        endDate: row.endDate,
        needsTransport: plan.tripType === "ROUND_TOUR" || plan.tripType === "TRANSPORT_ONLY",
      },
    });
  }
  return { id: row.id, reference: row.reference, agentId: row.agentId, agentCompanyId: row.agentCompanyId, managerId: row.managerId, clientName: plan.clientName, status: to, plan, priced: row.priced as PricedQuotation, startDate: row.startDate, endDate: row.endDate, flights: effectiveFlights(plan, row.flightDetails) };
}
