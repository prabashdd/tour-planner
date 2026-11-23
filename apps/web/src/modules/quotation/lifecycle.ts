import { eq } from "drizzle-orm";
import { hasPermission, PERMISSIONS, type SessionUser } from "@/modules/identity";
import { DomainError } from "@/modules/shared";
import { audit, getDb, type Tx } from "@/modules/shared/server";
import { canView, forbidden, isOwner, notFound } from "./access";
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
  managerId: string | null;
  clientName: string;
  status: QuotationStatus;
  plan: Plan;
  priced: PricedQuotation;
  startDate: string | null;
  endDate: string | null;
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
export async function agentConfirm(actor: SessionUser, id: number): Promise<void> {
  await getDb().transaction(async (tx) => {
    const row = await lockRow(tx, id);
    if (!canView(actor, row)) throw notFound();
    if (!isOwner(actor, row) || !hasPermission(actor, PERMISSIONS.QUOTATION_CREATE)) throw forbidden();
    if (row.status !== "FINALIZED") throw new DomainError("state", "Only a quotation the Manager has approved can be confirmed.");
    await moveQuotation(tx, actor.id, id, "AGENT_CONFIRMED");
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
  return { id: row.id, reference: row.reference, agentId: row.agentId, managerId: row.managerId, clientName: plan.clientName, status: to, plan, priced: row.priced as PricedQuotation, startDate: row.startDate, endDate: row.endDate };
}
