/**
 * Reading and saving a quotation's costing sheet, and switching what prices the quotation between the plan and the sheet
 * (ADR 0007). Every function checks the acting user and runs in one transaction; saving re-prices the quotation in it.
 */
import { eq } from "drizzle-orm";
import { PERMISSIONS, hasPermission, type SessionUser } from "@/modules/identity";
import { getNationality } from "@/modules/masterdata/server";
import { DomainError } from "@/modules/shared";
import { audit, getDb, type Tx } from "@/modules/shared/server";
import { canSeeSheet, canUseSheet, canView, forbidden, notFound } from "./access";
import { costingSheetEnabled } from "./feature";
import { seedSheetFromPlan, startingSheet } from "./costing";
import type { PricedQuotation } from "./engine/types";
import { planSchema, type Plan } from "./plan";
import { reviewDecision } from "./engine/rules";
import { quotation } from "./schema";
import { columnsFor, createQuotation, loadAdditions, lockRow, priceAndCorrect, recordEvent } from "./service";
import { sheetSchema, type Sheet } from "./sheet";
import { payingGuests, pricingSheet, withPlanEntrance } from "./sheet-pricing";

type Row = typeof quotation.$inferSelect;

export type SheetView = {
  id: number;
  reference: string;
  status: Row["status"];
  /** What prices the quotation now. */
  basis: "PLAN" | "SHEET";
  sheet: Sheet;
  /** The sheet was made just now from the plan (or from nothing) and has not been saved: nothing changes until the Manager uses it. */
  derived: boolean;
  plan: Plan;
  priced: PricedQuotation;
  persons: number;
  /** Distance a Manager added to the whole trip in review: counted in the sheet's kilometres, changed in the review panel. */
  extraKm: { km: number; note: string | null };
  nationalityName: string | null;
  clientName: string;
  canEdit: boolean;
  frozen: boolean;
};

/** Parse a sheet from what the browser sent, with a message a person can act on. */
export function parseSheet(input: unknown): Sheet {
  const parsed = sheetSchema.safeParse(input);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0]!;
  const where = issue.path.length ? issue.path.join(" > ") : "the sheet";
  throw new DomainError("invalid", `The sheet could not be saved: ${where}: ${issue.message}.`);
}

const hasContent = (plan: Plan) => plan.stays.length > 0 || plan.destinations.length > 0;

export async function getCostingSheet(actor: SessionUser, id: number): Promise<SheetView> {
  const db = getDb();
  const [row] = await db.select().from(quotation).where(eq(quotation.id, id)).limit(1);
  if (!row || !canSeeSheet(actor, row)) throw notFound();
  const plan = planSchema.parse(row.plan);
  const frozen = row.lockedAt !== null || row.status === "CANCELLED";
  const stored = row.costing ? sheetSchema.parse(row.costing) : null;
  const additions = await loadAdditions(db, id);

  let sheet = stored;
  let derived = false;
  let priced: PricedQuotation;
  let planned: PricedQuotation | null = null;
  if (frozen && row.priced) priced = row.priced;
  else {
    const result = await priceAndCorrect(db, plan, additions, pricingSheet(row));
    priced = result.priced;
    planned = result.planned;
  }
  if (!sheet) {
    // The Agent's quotation viewed as a sheet: made from the plan's own price, with today's master data.
    const planPriced = row.pricingBasis === "SHEET" ? (await priceAndCorrect(db, plan, additions, null)).priced : priced;
    sheet = hasContent(plan) ? await seedSheetFromPlan(db, plan, planPriced) : await startingSheet(db, plan);
    derived = true;
  }
  // The places the Agent added in Step 6 are entrance lines the plan owns (rebuilt each time).
  if (planned) sheet = withPlanEntrance(sheet, planned, plan);
  const nationality = plan.nationality ? await getNationality(plan.nationality, db) : null;
  return {
    id: row.id,
    reference: row.reference,
    status: row.status,
    basis: row.pricingBasis === "SHEET" ? "SHEET" : "PLAN",
    sheet,
    derived,
    plan,
    priced,
    persons: payingGuests(plan),
    extraKm: { km: additions.extraKm, note: additions.extraKmNote },
    nationalityName: nationality?.name ?? null,
    clientName: plan.clientName,
    canEdit: canUseSheet(actor, row) && !frozen,
    frozen,
  };
}

/** Re-price a quotation from its saved plan and sheet, and write the result and the header columns. */
async function reprice(tx: Tx, actor: SessionUser, row: Row, sheetUsed: Sheet | null, extra: Partial<typeof quotation.$inferInsert> = {}) {
  const plan = planSchema.parse(row.plan);
  const { plan: corrected, priced } = await priceAndCorrect(tx, plan, await loadAdditions(tx, row.id), sheetUsed);
  const draft = row.status === "DRAFT";
  const review = draft ? reviewDecision(actor.role) : null;
  await tx
    .update(quotation)
    .set({
      plan: corrected,
      priced,
      ...columnsFor(corrected, priced),
      ...(review ? { reviewRequired: review.required } : {}),
      updatedAt: new Date(),
      version: row.version + 1,
      ...extra,
    })
    .where(eq(quotation.id, row.id));
}

async function lockForSheet(tx: Tx, actor: SessionUser, id: number): Promise<Row> {
  const row = await lockRow(tx, id);
  if (!canView(actor, row)) throw notFound();
  if (!hasPermission(actor, PERMISSIONS.QUOTATION_COSTING_SHEET)) throw forbidden();
  if (!canUseSheet(actor, row)) throw new DomainError("locked", row.status === "DRAFT" ? "Only the Manager who owns this Draft can change its costing sheet." : "This quotation can no longer be changed.");
  return row;
}

/** Save the sheet. When the sheet prices the quotation, the price, the checks and the review flag follow in the same transaction. */
export async function saveCostingSheet(actor: SessionUser, id: number, input: unknown): Promise<{ totalCents: number | null; basis: "PLAN" | "SHEET" }> {
  const sheet = parseSheet(input);
  return getDb().transaction(async (tx) => {
    const row = await lockForSheet(tx, actor, id);
    const basis = row.pricingBasis === "SHEET" ? "SHEET" : "PLAN";
    if (basis === "SHEET") await reprice(tx, actor, row, sheet, { costing: sheet });
    else await tx.update(quotation).set({ costing: sheet, updatedAt: new Date(), version: row.version + 1 }).where(eq(quotation.id, id));
    const [after] = await tx.select({ total: quotation.totalCents }).from(quotation).where(eq(quotation.id, id)).limit(1);
    return { totalCents: after?.total ?? null, basis };
  });
}

/** Choose what prices the quotation: the Agent's plan, or the Manager's costing sheet (made from the plan the first time). */
export async function setPricingBasis(actor: SessionUser, id: number, basis: "PLAN" | "SHEET"): Promise<void> {
  await getDb().transaction(async (tx) => {
    const row = await lockForSheet(tx, actor, id);
    if (row.pricingBasis === basis) return;
    if (basis === "SHEET") {
      const plan = planSchema.parse(row.plan);
      let sheet = row.costing ? sheetSchema.parse(row.costing) : null;
      if (!sheet) {
        const planPriced = (await priceAndCorrect(tx, plan, await loadAdditions(tx, id), null)).priced;
        sheet = hasContent(plan) ? await seedSheetFromPlan(tx, plan, planPriced) : await startingSheet(tx, plan);
      }
      await reprice(tx, actor, { ...row, pricingBasis: "SHEET" }, sheet, { pricingBasis: "SHEET", costing: sheet });
      await recordEvent(tx, id, actor.id, "SHEET_ON", "Priced on the costing sheet");
    } else {
      await reprice(tx, actor, { ...row, pricingBasis: "PLAN" }, null, { pricingBasis: "PLAN" });
      await recordEvent(tx, id, actor.id, "SHEET_OFF", "Priced on the plan again");
    }
    await audit(tx, { actor: actor.id, action: basis === "SHEET" ? "quotation.sheet_on" : "quotation.sheet_off", subjectType: "quotation", subjectId: String(id) });
  });
}

/** A Manager starts a quotation in the costing sheet: a Draft that is priced on the sheet from the first moment. */
export async function startSheetQuotation(actor: SessionUser, companyId?: string | null): Promise<{ id: number }> {
  if (!hasPermission(actor, PERMISSIONS.QUOTATION_COSTING_SHEET)) throw forbidden();
  if (!costingSheetEnabled()) throw new DomainError("sheet_off", "The costing sheet is switched off for now. Plan the tour step by step.");
  const { id } = await createQuotation(actor, {}, { companyId });
  await setPricingBasis(actor, id, "SHEET");
  return { id };
}
