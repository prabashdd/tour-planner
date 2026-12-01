/** One rate-sync run: fetch the sheet, check it, build the diff, apply it (or only preview it), and keep a record. */
import { desc, eq, sql } from "drizzle-orm";
import { getSetting } from "@/modules/settings/server";
import { audit, getDb } from "@/modules/shared/server";
import { DomainError, isDomainError } from "@/modules/shared";
import { rateSyncRun } from "../schema";
import { applyPlan, loadSnapshot } from "./apply";
import { applyOtherPlan, loadOtherSnapshot } from "./other-apply";
import { planOther, type OtherOp } from "./other-plan";
import { googleSheetSource, type SheetSource } from "./google";
import { buildPlan, type DiffEntry, type Plan } from "./plan";
import type { SyncError } from "./parse";
import { parseRateSheet, remapErrors, type RateSheet } from "./wide";

export type SyncTrigger = "MANUAL" | "CRON" | "FILE";

export type RunDiff = { entries: DiffEntry[]; errors: SyncError[]; truncated: boolean };

export type SyncOutcome =
  | { skipped: true; reason: string }
  | { skipped: false; runId: number; status: "APPLIED" | "PREVIEW" | "FAILED"; counts: Record<string, number>; message: string | null };

const MAX_ENTRIES = 5000;

/** Today in Sri Lanka: the day a changed rate of the other families starts when the sheet gives no date. */
const colomboDay = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
const LOCK_KEY = 7_101_001;

export async function runRateSync(input: { actor: string; trigger: SyncTrigger; source?: SheetSource; apply?: boolean }): Promise<SyncOutcome> {
  const db = getDb();
  const enabled = await getSetting("ratesync.enabled", db);
  if (input.trigger === "CRON" && !enabled) return { skipped: true, reason: "The nightly sync is switched off in Settings." };
  const autoApply = await getSetting("ratesync.auto_apply", db);
  const apply = input.apply ?? (input.trigger === "CRON" ? autoApply : true);

  const [run] = await db.insert(rateSyncRun).values({ trigger: input.trigger, actor: input.actor, status: "RUNNING" }).returning({ id: rateSyncRun.id });
  const runId = run!.id;
  const finish = async (status: "APPLIED" | "PREVIEW" | "FAILED", counts: Record<string, number> | null, diff: RunDiff | null, message: string | null) => {
    await db.update(rateSyncRun).set({ status, counts, diff, message, finishedAt: new Date() }).where(eq(rateSyncRun.id, runId));
    return { skipped: false as const, runId, status, counts: counts ?? {}, message };
  };

  try {
    let source = input.source;
    if (!source) {
      const sheetId = (await getSetting("ratesync.sheet_id", db)).trim();
      if (!sheetId) throw new DomainError("no_sheet", "No Google Sheet ID is set in Settings > Rate sync.");
      source = googleSheetSource(sheetId);
    }
    const sheet = parseRateSheet(await source.fetchTabs());
    const fatal = sheet.errors.filter((e) => e.row === 0);
    if (fatal.length) {
      return await finish("FAILED", { errors: sheet.errors.length }, { entries: [], errors: sheet.errors, truncated: false }, fatal.map((e) => e.message).join(" "));
    }

    const toDiff = (plan: Plan): RunDiff => ({ entries: plan.diff.slice(0, MAX_ENTRIES), errors: plan.errors, truncated: plan.diff.length > MAX_ENTRIES });
    /** The planner's own messages name rows of the long layout; say the sheet's row and column instead (the sheet's own errors are already in those terms). The other rates are planned beside the hotels and joined to the same plan. */
    const planFor = (s: RateSheet, snapshot: Parameters<typeof buildPlan>[1], other: Parameters<typeof planOther>[1]): Plan & { otherOps: OtherOp[] } => {
      const plan = buildPlan(s, snapshot);
      const extra = planOther(s.other, other, colomboDay());
      const own = s.errors.length;
      const errors = [...s.errors, ...remapErrors(s.origin, plan.errors.slice(own)), ...extra.errors];
      return { ...plan, errors, diff: [...plan.diff, ...extra.diff], counts: { ...plan.counts, ...extra.counts, errors: errors.length }, otherOps: extra.ops };
    };

    if (!apply) {
      const plan = planFor(sheet, await loadSnapshot(db), await loadOtherSnapshot(db));
      return await finish("PREVIEW", plan.counts, toDiff(plan), `Checked ${source.describe}; nothing applied.`);
    }

    // Plan and apply under one lock, so two runs cannot both act on the same snapshot.
    const plan = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(${LOCK_KEY})`);
      const p = planFor(sheet, await loadSnapshot(tx), await loadOtherSnapshot(tx));
      await applyPlan(tx, p);
      await applyOtherPlan(tx, input.actor, p.otherOps);
      await audit(tx, { actor: input.actor, action: "masterdata.rate_sync", subjectType: "rate_sync_run", subjectId: String(runId), detail: { trigger: input.trigger, counts: p.counts } });
      return p;
    });
    return await finish("APPLIED", plan.counts, toDiff(plan), `Applied from ${source.describe}.`);
  } catch (error) {
    const message = isDomainError(error) ? error.message : "The sync stopped because of an unexpected error. Nothing was applied.";
    if (!isDomainError(error)) console.error("rate sync failed", error);
    return await finish("FAILED", null, null, message);
  }
}

export type SyncRunRow = typeof rateSyncRun.$inferSelect;

export async function listSyncRuns(limit = 20): Promise<SyncRunRow[]> {
  return getDb().select().from(rateSyncRun).orderBy(desc(rateSyncRun.startedAt)).limit(limit);
}

export async function getSyncRun(id: number): Promise<(SyncRunRow & { diff: RunDiff | null }) | null> {
  const [row] = await getDb().select().from(rateSyncRun).where(eq(rateSyncRun.id, id)).limit(1);
  return row ? { ...row, diff: (row.diff as RunDiff | null) ?? null } : null;
}
