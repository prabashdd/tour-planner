/**
 * The markup the system adds for each Agent company (ADR 0073). A Manager or Head Office sets it here; an Agent never sees it or the costs it is added to. A
 * company with no markup of its own gets the default in Settings (Quotations: "Default markup").
 */
import { eq } from "drizzle-orm";
import { DomainError } from "@/modules/shared";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import { logChange } from "./manage-common";
import * as t from "./schema";

const UUID = /^[0-9a-f-]{36}$/i;

/** The markups that have been set, by company id, as percentages. */
export async function listAgentCompanyMarkups(db: DbOrTx = getDb()): Promise<Map<string, number>> {
  const rows = await db.select().from(t.agentCompanyMarkup);
  return new Map(rows.map((r) => [r.companyId, Number(r.markupPercent)]));
}

/** The markup set for one company, or null when it has none (the default applies). */
export async function agentCompanyMarkupFor(companyId: string | null | undefined, db: DbOrTx = getDb()): Promise<number | null> {
  if (!companyId || !UUID.test(companyId)) return null;
  const [row] = await db.select({ p: t.agentCompanyMarkup.markupPercent }).from(t.agentCompanyMarkup).where(eq(t.agentCompanyMarkup.companyId, companyId)).limit(1);
  return row ? Number(row.p) : null;
}

/** Set a company's markup (0 to 100 %), or clear it (null) so the default applies again. Only the markup of quotations still open to change follows it. */
export async function setAgentCompanyMarkup(actor: string, companyId: string, percent: number | null): Promise<void> {
  if (!UUID.test(companyId)) throw new DomainError("invalid", "Choose an Agent company.", { companyId: "Choose a company" });
  if (percent !== null && (!Number.isFinite(percent) || percent < 0 || percent > 100)) throw new DomainError("invalid", "The markup must be between 0 and 100 percent.", { markupPercent: "Between 0 and 100" });
  await getDb().transaction(async (tx) => {
    if (percent === null) {
      const gone = await tx.delete(t.agentCompanyMarkup).where(eq(t.agentCompanyMarkup.companyId, companyId)).returning({ id: t.agentCompanyMarkup.companyId });
      if (gone.length) await logChange(tx, actor, "agent_company_markup", "deleted", companyId);
      return;
    }
    const value = (Math.round(percent * 100) / 100).toFixed(2);
    await tx
      .insert(t.agentCompanyMarkup)
      .values({ companyId, markupPercent: value, updatedBy: actor })
      .onConflictDoUpdate({ target: t.agentCompanyMarkup.companyId, set: { markupPercent: value, updatedBy: actor, updatedAt: new Date() } });
    await logChange(tx, actor, "agent_company_markup", "updated", companyId, { markupPercent: value });
  });
}
