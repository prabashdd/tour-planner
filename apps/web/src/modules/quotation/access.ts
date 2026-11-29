/** Who may see and do what with a quotation. The module applies this itself: pages and actions cannot forget it. */
import { and, eq, ne, or, type SQL } from "drizzle-orm";
import { hasPermission, PERMISSIONS, type SessionUser } from "@/modules/identity";
import { DomainError } from "@/modules/shared";
import { quotation } from "./schema";
import { costingSheetEnabled } from "./feature";

type Row = typeof quotation.$inferSelect;

export const forbidden = () => new DomainError("forbidden", "You do not have permission to do that.");
export const notFound = () => new DomainError("not_found", "That quotation was not found.");

/**
 * Head Office sees all. A Manager sees their own and every quotation that has left Draft: the Agents work for other companies, not in a Manager's team,
 * so a submitted quotation waits for any Manager (ADR 0029). An Agent sees their own. Nobody else sees any.
 */
export function visibilityFilter(actor: SessionUser): SQL | undefined {
  if (hasPermission(actor, PERMISSIONS.QUOTATION_VIEW_ALL)) return undefined;
  if (hasPermission(actor, PERMISSIONS.QUOTATION_VIEW_TEAM)) return or(eq(quotation.agentId, actor.id), ne(quotation.status, "DRAFT"));
  if (hasPermission(actor, PERMISSIONS.QUOTATION_CREATE)) return eq(quotation.agentId, actor.id);
  throw forbidden();
}

export function canView(actor: SessionUser, row: Row): boolean {
  if (hasPermission(actor, PERMISSIONS.QUOTATION_VIEW_ALL)) return true;
  if (row.agentId === actor.id) return hasPermission(actor, PERMISSIONS.QUOTATION_CREATE) || hasPermission(actor, PERMISSIONS.QUOTATION_VIEW_TEAM);
  return hasPermission(actor, PERMISSIONS.QUOTATION_VIEW_TEAM) && row.status !== "DRAFT";
}

export const isOwner = (actor: SessionUser, row: Row) => row.agentId === actor.id;

/** The Agent edits their own Draft; nobody edits a quotation under review or Finalized. */
export function canEdit(actor: SessionUser, row: Row): boolean {
  return isOwner(actor, row) && row.status === "DRAFT" && hasPermission(actor, PERMISSIONS.QUOTATION_CREATE);
}

/** Any Manager, or Head Office, reviews what is Submitted (ADR 0029). Nobody approves their own. */
export function canReview(actor: SessionUser, row: Row): boolean {
  if (row.status !== "SUBMITTED" || !hasPermission(actor, PERMISSIONS.QUOTATION_REVIEW)) return false;
  if (row.agentId === actor.id && actor.role !== "ADMIN") return false; // nobody approves their own quotation
  return true;
}

/**
 * The Manager's extras (miscellaneous costs, extra distance): the reviewer while a quotation is Submitted, and anyone who
 * holds the permission while building their own Draft (Head Office, or a Manager who plans a tour).
 */
export function canAddMisc(actor: SessionUser, row: Row): boolean {
  if (!hasPermission(actor, PERMISSIONS.QUOTATION_MISC_COSTS)) return false;
  return canReview(actor, row) || canEdit(actor, row);
}

/**
 * The costing sheet (ADR 0007) is for Managers and Head Office: they work in it on their own Draft and on what they review.
 * Seeing it needs the permission and sight of the quotation; changing it also needs the right to edit or review.
 */
export function canSeeSheet(actor: SessionUser, row: Row): boolean {
  return costingSheetEnabled() && hasPermission(actor, PERMISSIONS.QUOTATION_COSTING_SHEET) && canView(actor, row);
}

export function canUseSheet(actor: SessionUser, row: Row): boolean {
  return costingSheetEnabled() && hasPermission(actor, PERMISSIONS.QUOTATION_COSTING_SHEET) && (canEdit(actor, row) || canReview(actor, row));
}

export function canCancel(actor: SessionUser, row: Row): boolean {
  if (!["DRAFT", "SUBMITTED", "FINALIZED", "AGENT_CONFIRMED"].includes(row.status)) return false;
  return isOwner(actor, row) || hasPermission(actor, PERMISSIONS.QUOTATION_VIEW_ALL);
}

export const andAll = (...parts: (SQL | undefined)[]) => and(...parts);
