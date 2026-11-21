/**
 * The generic versioned rate (small rate families). Reading: findRate (most specific row in force on a date).
 * Writing: setRate (close the open row the day before, open a new one; nothing is ever overwritten).
 */
import { and, asc, desc, eq, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { getSetting } from "@/modules/settings/server";
import { audit, getDb, type DbOrTx, type Tx } from "@/modules/shared/server";
import { DomainError, parseUsd, toDecimalString, type Cents } from "@/modules/shared";
import { rate, RATE_FAMILIES, type RateFamily } from "./schema";

export type FeeClass = "LOCAL" | "SAARC" | "FOREIGN";
export type Currency = "USD" | "LKR" | "PERCENT";

export type RateKey = {
  family: RateFamily;
  subjectId?: number | null;
  seasonId?: number | null;
  feeClass?: FeeClass | null;
  kind?: string | null;
};

export type FoundRate = {
  id: number;
  /** Whole cents (or whole paise of rupees) of `currency`; for PERCENT, hundredths of a percent. */
  cents: Cents;
  currency: Currency;
  effectiveFrom: string;
  source: string;
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function assertIsoDate(value: string, what = "date"): void {
  if (!ISO_DATE.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new DomainError("invalid_date", `${what} must be a date like 2027-01-31.`);
  }
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** True when demo rows must be left out (Settings > Show demo data is off). */
export async function demoHidden(db: DbOrTx = getDb()): Promise<boolean> {
  return !(await getSetting("system.demo_data_visible", db));
}

const eqOrNull = <T>(column: Parameters<typeof eq>[0], value: T | null | undefined): SQL =>
  value === null || value === undefined ? isNull(column) : (eq(column, value) as SQL);

/** The rate in force on `at` for the key. A row with no season / fee class applies to all, but a specific row wins. */
export async function findRate(key: RateKey, at: string, db: DbOrTx = getDb()): Promise<FoundRate | null> {
  assertIsoDate(at, "Rate date");
  const hideDemo = await demoHidden(db);
  const [row] = await db
    .select()
    .from(rate)
    .where(
      and(
        eq(rate.family, key.family),
        eqOrNull(rate.subjectId, key.subjectId),
        eqOrNull(rate.kind, key.kind),
        key.seasonId == null ? isNull(rate.seasonId) : or(eq(rate.seasonId, key.seasonId), isNull(rate.seasonId)),
        key.feeClass == null ? isNull(rate.feeClass) : or(eq(rate.feeClass, key.feeClass), isNull(rate.feeClass)),
        sql`${rate.effectiveFrom} <= ${at}`,
        or(isNull(rate.effectiveTo), sql`${rate.effectiveTo} >= ${at}`),
        hideDemo ? ne(rate.source, "DEMO") : undefined,
      ),
    )
    .orderBy(
      desc(sql`(${rate.seasonId} is not null)`),
      desc(sql`(${rate.feeClass} is not null)`),
      desc(rate.effectiveFrom),
      asc(rate.id),
    )
    .limit(1);
  if (!row) return null;
  return {
    id: row.id,
    cents: parseUsd(row.amount),
    currency: row.currency as Currency,
    effectiveFrom: row.effectiveFrom,
    source: row.source,
  };
}

export type SetRateInput = RateKey & {
  /** A plain decimal such as "12.50". */
  amount: string;
  currency: Currency;
  /** The first day the new value applies. */
  effectiveFrom: string;
};

/** Head Office sets a new value: the open row for the same key ends the day before, a new one opens. Audited. */
export async function setRate(actor: string, input: SetRateInput, source: "MANUAL" | "SHEET" | "DEMO" = "MANUAL"): Promise<{ id: number }> {
  return getDb().transaction((tx) => setRateInTx(tx, actor, input, source));
}

/** Same as setRate, inside a transaction the caller already holds (so a promotion and its value save together). */
export async function setRateInTx(tx: Tx, actor: string, input: SetRateInput, source: "MANUAL" | "SHEET" | "DEMO" = "MANUAL"): Promise<{ id: number }> {
  if (!(RATE_FAMILIES as readonly string[]).includes(input.family)) {
    throw new DomainError("invalid_family", "Unknown rate family.");
  }
  assertIsoDate(input.effectiveFrom, "Start date");
  let cents: Cents;
  try {
    cents = parseUsd(input.amount);
  } catch {
    throw new DomainError("invalid_amount", "Enter an amount such as 12.50.", { amount: "Enter an amount such as 12.50." });
  }
  if (cents < 0) throw new DomainError("invalid_amount", "The amount cannot be negative.", { amount: "The amount cannot be negative." });
  const amount = toDecimalString(cents);

  {
    const sameKey = and(
      eq(rate.family, input.family),
      eqOrNull(rate.subjectId, input.subjectId),
      eqOrNull(rate.kind, input.kind),
      eqOrNull(rate.seasonId, input.seasonId),
      eqOrNull(rate.feeClass, input.feeClass),
      isNull(rate.effectiveTo),
    );
    const [open] = await tx.select().from(rate).where(sameKey).limit(1);
    if (open) {
      if (input.effectiveFrom <= open.effectiveFrom) {
        throw new DomainError("start_not_after", `The new rate must start after ${open.effectiveFrom}, when the current one began.`, {
          effectiveFrom: `Must be after ${open.effectiveFrom}.`,
        });
      }
      await tx.update(rate).set({ effectiveTo: addDays(input.effectiveFrom, -1) }).where(eq(rate.id, open.id));
    }
    const [created] = await tx
      .insert(rate)
      .values({
        family: input.family,
        subjectId: input.subjectId ?? null,
        seasonId: input.seasonId ?? null,
        feeClass: input.feeClass ?? null,
        kind: input.kind ?? null,
        amount,
        currency: input.currency,
        effectiveFrom: input.effectiveFrom,
        source,
        createdBy: actor,
      })
      .returning({ id: rate.id });
    await audit(tx, {
      actor,
      action: "masterdata.rate_set",
      subjectType: "rate",
      subjectId: String(created!.id),
      detail: { family: input.family, subjectId: input.subjectId ?? null, seasonId: input.seasonId ?? null, feeClass: input.feeClass ?? null, kind: input.kind ?? null, amount, currency: input.currency, from: input.effectiveFrom, replaced: open ? { id: open.id, amount: open.amount } : null },
    });
    return { id: created!.id };
  }
}
