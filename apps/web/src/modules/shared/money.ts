/**
 * Money is integer US cents (FRS FR-9.2: USD only). Never floats. See docs/adr/0003.
 *
 * Rounding rule (documented once, used everywhere): every priced line is rounded to a whole cent,
 * half away from zero, at the line - never on the running total. Quotation totals are sums of rounded lines.
 * All arithmetic goes through BigInt so large amounts cannot lose precision.
 */

/** Integer number of US cents. May be negative (discounts, credits). */
export type Cents = number;

const MAX_SAFE = Number.MAX_SAFE_INTEGER;

function assertCents(value: number, what = "amount"): Cents {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${what} must be a whole number of cents, got ${value}`);
  }
  return value;
}

/** Validate that a number is a whole number of cents. */
export function cents(value: number): Cents {
  return assertCents(value);
}

/** Divide two integers, rounding half away from zero. Exact (BigInt). */
function roundDiv(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) throw new RangeError("division by zero");
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  const q = (2n * n + d) / (2n * d);
  return negative ? -q : q;
}

function toNumber(value: bigint): Cents {
  if (value > BigInt(MAX_SAFE) || value < -BigInt(MAX_SAFE)) {
    throw new RangeError("amount is too large");
  }
  return Number(value);
}

/** A decimal with at most `places` fractional digits, as an integer scaled by 10^places. */
function scaled(value: number, places: number, what: string): bigint {
  if (!Number.isFinite(value)) throw new RangeError(`${what} must be a finite number`);
  return BigInt(Math.round(value * 10 ** places));
}

/** Parse a dollar amount such as "12", "12.3", "1,234.50", "$12.34" or "-5.00" into cents. */
export function parseUsd(text: string): Cents {
  const cleaned = text.trim().replace(/[$,\s]/g, "");
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) throw new RangeError(`not a valid dollar amount: "${text}"`);
  const [, sign, whole, fraction = ""] = match;
  const value = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return assertCents(sign === "-" ? -value : value);
}

/** "1234.50" - plain decimal string for storage and exchange (numeric(12,2) in the database). */
export function toDecimalString(value: Cents): string {
  assertCents(value);
  const negative = value < 0;
  const abs = Math.abs(value);
  const whole = Math.trunc(abs / 100);
  const fraction = String(abs % 100).padStart(2, "0");
  return `${negative ? "-" : ""}${whole}.${fraction}`;
}

/** "$1,234.50" for display. */
export function formatUsd(value: Cents): string {
  assertCents(value);
  const negative = value < 0;
  const abs = Math.abs(value);
  const whole = Math.trunc(abs / 100).toLocaleString("en-US");
  const fraction = String(abs % 100).padStart(2, "0");
  return `${negative ? "-" : ""}$${whole}.${fraction}`;
}

/** Sum of whole-cent amounts. */
export function sum(...values: Cents[]): Cents {
  let total = 0n;
  for (const v of values) total += BigInt(assertCents(v));
  return toNumber(total);
}

/** `percent` of an amount, rounded to a whole cent. percent may have up to 2 decimals (18, 7.5, 12.25). */
export function percentOf(value: Cents, percent: number): Cents {
  assertCents(value);
  const basisPoints = scaled(percent, 2, "percent");
  return toNumber(roundDiv(BigInt(value) * basisPoints, 10_000n));
}

/** An amount plus `percent` of it (for example 18% tax on an entry fee). */
export function addPercent(value: Cents, percent: number): Cents {
  return sum(value, percentOf(value, percent));
}

/** Multiply an amount by a decimal factor with at most 4 decimals (km, nights, people), rounded to a whole cent. */
export function multiply(value: Cents, factor: number): Cents {
  assertCents(value);
  return toNumber(roundDiv(BigInt(value) * scaled(factor, 4, "factor"), 10_000n));
}

/** Convert Sri Lankan rupee cents to US cents at `lkrPerUsd` (rate with at most 4 decimals). */
export function lkrToUsd(lkrCents: Cents, lkrPerUsd: number): Cents {
  assertCents(lkrCents);
  const rate = scaled(lkrPerUsd, 4, "exchange rate");
  if (rate <= 0n) throw new RangeError("exchange rate must be above zero");
  return toNumber(roundDiv(BigInt(lkrCents) * 10_000n, rate));
}
