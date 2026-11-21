/** Reading the loose text a person types into a spreadsheet cell: dates, yes/no, numbers, money. */
import { parseUsd, type Cents } from "@/modules/shared";

export class CellError extends Error {}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function iso(y: number, m: number, d: number): string {
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    throw new CellError(`"${y}-${m}-${d}" is not a real date`);
  }
  return date.toISOString().slice(0, 10);
}

/** 2027-01-31, 31/01/2027 (day first), 31.01.2027, 31 Jan 2027 or 31-Jan-2027. */
export function parseDate(text: string): string {
  const s = text.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(s);
  if (m) return iso(Number(m[3]), Number(m[2]), Number(m[1]));
  m = /^(\d{1,2})[\s-]([A-Za-z]{3,9})[\s-,]*(\d{4})$/.exec(s);
  if (m) {
    const month = MONTHS.indexOf(m[2]!.slice(0, 3).toLowerCase());
    if (month >= 0) return iso(Number(m[3]), month + 1, Number(m[1]));
  }
  throw new CellError(`"${s}" is not a date (use 2027-01-31 or 31/01/2027)`);
}

export function parseBool(text: string): boolean {
  const s = text.trim().toLowerCase();
  if (["yes", "y", "true", "1", "included", "x"].includes(s)) return true;
  if (["no", "n", "false", "0", "excluded"].includes(s)) return false;
  throw new CellError(`"${text.trim()}" is not yes or no`);
}

/** An amount such as 125, 125.50, $1,250.00 or LKR 4,500 as whole cents. */
export function parseMoney(text: string): Cents {
  const cleaned = text.trim().replace(/^(usd|lkr|rs\.?|us\$|\$)\s*/i, "");
  try {
    return parseUsd(cleaned);
  } catch {
    throw new CellError(`"${text.trim()}" is not an amount (use 125 or 125.50)`);
  }
}

export function parseNumber(text: string): number {
  const n = Number(text.trim().replace(/,/g, ""));
  if (!Number.isFinite(n)) throw new CellError(`"${text.trim()}" is not a number`);
  return n;
}

export function parseInteger(text: string): number {
  const n = parseNumber(text);
  if (!Number.isInteger(n)) throw new CellError(`"${text.trim()}" must be a whole number`);
  return n;
}
