/** Whether a team's quotations need a Manager's review (FR-10.1, confirmed rule: below 8% markup). */
import { eq } from "drizzle-orm";
import { hasPermission, PERMISSIONS, type SessionUser } from "@/modules/identity";
import { getSetting } from "@/modules/settings/server";
import { audit, getDb, type DbOrTx } from "@/modules/shared/server";
import { DomainError } from "@/modules/shared";
import { forbidden } from "./access";
import { reviewDecision, type ReviewMode } from "./engine/rules";
import { teamPolicy } from "./schema";

export type TeamPolicyView = { managerId: string; mode: ReviewMode; thresholdPercent: number | null };

export async function getTeamPolicy(managerId: string | null, db: DbOrTx = getDb()): Promise<{ mode: ReviewMode; thresholdPercent: number }> {
  const company = Number(await getSetting("pricing.markup_review_threshold_percent", db));
  // ADR 0027: every quotation is reviewed unless Head Office has set a team's policy by hand (and an Agent never finalizes either way).
  if (!managerId) return { mode: "ALWAYS", thresholdPercent: company };
  const [row] = await db.select().from(teamPolicy).where(eq(teamPolicy.managerId, managerId)).limit(1);
  return { mode: (row?.reviewMode ?? "ALWAYS") as ReviewMode, thresholdPercent: row?.thresholdPercent != null ? Number(row.thresholdPercent) : company };
}

export async function listTeamPolicies(actor: SessionUser, db: DbOrTx = getDb()): Promise<TeamPolicyView[]> {
  if (!hasPermission(actor, PERMISSIONS.SETTINGS_MANAGE)) throw forbidden();
  const rows = await db.select().from(teamPolicy);
  return rows.map((r) => ({ managerId: r.managerId, mode: r.reviewMode as ReviewMode, thresholdPercent: r.thresholdPercent === null ? null : Number(r.thresholdPercent) }));
}

/** Head Office sets whether a Manager's team is reviewed always, never, or by the markup rule (with its own threshold if wanted). */
export async function setTeamPolicy(actor: SessionUser, managerId: string, input: { mode: ReviewMode; thresholdPercent: number | null }): Promise<void> {
  if (!hasPermission(actor, PERMISSIONS.SETTINGS_MANAGE)) throw forbidden();
  if (!["RULE", "ALWAYS", "NEVER"].includes(input.mode)) throw new DomainError("invalid", "Choose how this team is reviewed.", { mode: "Choose one" });
  const t = input.thresholdPercent;
  if (t !== null && (!Number.isFinite(t) || t < 0 || t > 100)) throw new DomainError("invalid", "The threshold must be between 0 and 100.", { thresholdPercent: "Between 0 and 100" });
  await getDb().transaction(async (tx) => {
    await tx
      .insert(teamPolicy)
      .values({ managerId, reviewMode: input.mode, thresholdPercent: input.mode === "RULE" && t !== null ? t.toFixed(2) : null, updatedBy: actor.id })
      .onConflictDoUpdate({
        target: teamPolicy.managerId,
        set: { reviewMode: input.mode, thresholdPercent: input.mode === "RULE" && t !== null ? t.toFixed(2) : null, updatedBy: actor.id, updatedAt: new Date() },
      });
    await audit(tx, { actor: actor.id, action: "quotation.team_policy_changed", subjectType: "user", subjectId: managerId, detail: { mode: input.mode, thresholdPercent: t } });
  });
}

export async function evaluateReview(managerId: string | null, markupPercent: number, db: DbOrTx = getDb()) {
  const policy = await getTeamPolicy(managerId, db);
  return reviewDecision({ mode: policy.mode, markupPercent, thresholdPercent: policy.thresholdPercent });
}
