/**
 * The easy-to-fill layout of the rate sheet (ADR 0078), turned into the long layout that parse.ts reads. The planner and the applier do not change.
 *
 *  - Rates: one row per hotel, period and room, with a column for each meal plan and occupancy ("BB Double", "HB Single"...) and "Whole unit". A blank
 *    cell is a rate that is not offered (and, like a deleted row before, is only flagged if it was there). One cell becomes one long Rates row.
 *  - Hotels: optional columns for the extra bed and baby cot prices, up to three child age bands (a charge for sharing and for an extra bed), one
 *    cancellation rule and one minimum-stay rule. They become rows of the Supplements, Child policy and Cancellation & stay tabs, added to any rows
 *    those tabs already have (gala dinners and other lines stay on the long tabs).
 *
 * Nothing here touches the database. Errors are reported against the sheet the person fills in (the Rates or Hotels row and the column), not the long rows.
 */
import { CellError, parseMoney } from "./cells";
import { parseOther, type OtherSheet } from "./other";
import { parseSheet, TAB, type ParsedSheet, type RawTabs, type SyncError } from "./parse";

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Where a generated long row came from in the sheet: its tab and row, and the column (for the cell's own message). */
export type Origin = Map<string, { tab: string; row: number; column: string | null; field: string | null }>;

const key = (tab: string, row: number) => `${tab}|${row}`;

const OCCUPANCY: Record<string, "SGL" | "DBL" | "TPL"> = { single: "SGL", sgl: "SGL", double: "DBL", dbl: "DBL", triple: "TPL", tpl: "TPL" };
const MATRIX = /^\s*([A-Za-z]{2,3})\s+(single|double|triple|sgl|dbl|tpl)\s*$/i;
const UNIT = /^\s*(whole unit|unit)(\s+rate)?\s*$/i;

const firstFilled = (cells: string[][]) => cells.findIndex((r) => r.some((c) => c.trim() !== ""));
const isNote = (line: string[]) => (line[0] ?? "").trim().startsWith("#");
const blank = (line: string[]) => line.every((c) => c.trim() === "");

type Expanded = { tabs: RawTabs; origin: Origin; errors: SyncError[] };

const RATES_HEADER = ["Hotel", "Period", "Room", "Meal plan", "Occupancy", "Amount", "Note"];
const SUPPLEMENTS_HEADER = ["Hotel", "Kind", "Label", "Amount", "Unit", "Compulsory", "Applies on", "Note"];
const CHILD_HEADER = ["Hotel", "Applies to", "Age from", "Age to", "Bed arrangement", "Meal plan", "Charge", "Percent", "Amount", "Note"];
const RULES_HEADER = ["Rule", "Hotel", "Period", "Within days", "Penalty percent", "Penalty basis", "From", "To", "Min nights", "Note"];

/** Rows to add to a long tab: placed by header name into the tab's own header if it has one, else under the standard header. */
function appendTo(existing: string[][] | undefined, standard: string[], rows: Record<string, string>[]): { cells: string[][]; firstNew: number } {
  const headerAt = existing ? firstFilled(existing) : -1;
  if (!existing || headerAt < 0) return { cells: [standard, ...rows.map((r) => standard.map((h) => r[h] ?? ""))], firstNew: 2 };
  const header = (existing[headerAt] ?? []).map(norm);
  const at = (name: string) => header.indexOf(norm(name));
  const placed = rows.map((r) => {
    const line = Array<string>(header.length).fill("");
    for (const [name, value] of Object.entries(r)) {
      const i = at(name);
      if (i >= 0) line[i] = value;
    }
    return line;
  });
  return { cells: [...existing, ...placed], firstNew: existing.length + 1 };
}

/** Child charge as typed: FREE, 50% (of the adult rate) or an amount per child per night. */
function chargeOf(text: string): { charge: "FREE" | "PERCENT" | "FIXED"; percent: string; amount: string } {
  const t = text.trim();
  if (/^free$/i.test(t)) return { charge: "FREE", percent: "", amount: "" };
  const percent = /^(\d+(?:\.\d+)?)\s*%$/.exec(t);
  if (percent) return { charge: "PERCENT", percent: percent[1]!, amount: "" };
  if (parseMoney(t) === 0) return { charge: "FREE", percent: "", amount: "" };
  return { charge: "FIXED", percent: "", amount: t };
}

export function expandWide(tabs: RawTabs): Expanded {
  const out: RawTabs = { ...tabs };
  const origin: Origin = new Map();
  const errors: SyncError[] = [];
  const realName = (tab: string) => Object.keys(tabs).find((k) => norm(k) === norm(tab));

  // ---- Rates: one cell, one rate
  const ratesName = realName(TAB.rates);
  const rates = ratesName ? tabs[ratesName]! : null;
  if (rates && ratesName) {
    const headerAt = firstFilled(rates);
    const header = headerAt < 0 ? [] : (rates[headerAt] ?? []);
    const columns = header.flatMap((h, i) => {
      const m = MATRIX.exec(h);
      if (m && OCCUPANCY[m[2]!.toLowerCase()]) return [{ at: i, label: h.trim(), plan: m[1]!.toUpperCase(), occupancy: OCCUPANCY[m[2]!.toLowerCase()]! as string }];
      if (UNIT.test(h)) return [{ at: i, label: h.trim(), plan: "", occupancy: "UNIT" }];
      return [];
    });
    if (columns.length > 0 && !header.some((h) => norm(h) === "occupancy")) {
      const find = (...names: string[]) => header.findIndex((h) => names.includes(norm(h)));
      const hotelAt = find("hotel", "property");
      const periodAt = find("period", "period label");
      const roomAt = find("room", "room type");
      const noteAt = find("note", "notes");
      const long: string[][] = [RATES_HEADER];
      for (let i = headerAt + 1; i < rates.length; i++) {
        const line = rates[i] ?? [];
        if (blank(line) || isNote(line)) continue;
        const cell = (at: number) => (at >= 0 ? (line[at] ?? "").trim() : "");
        for (const c of columns) {
          const amount = (line[c.at] ?? "").trim();
          if (amount === "") continue;
          long.push([cell(hotelAt), cell(periodAt), cell(roomAt), c.plan, c.occupancy, amount, cell(noteAt)]);
          origin.set(key(TAB.rates, long.length), { tab: TAB.rates, row: i + 1, column: c.label, field: "Amount" });
        }
      }
      out[ratesName] = long;
    }
  }

  // ---- Hotels: the extra columns become rows of the long tabs
  const hotelsName = realName(TAB.hotels);
  const hotels = hotelsName ? tabs[hotelsName]! : null;
  if (hotels) {
    const headerAt = firstFilled(hotels);
    const header = headerAt < 0 ? [] : (hotels[headerAt] ?? []).map(norm);
    const at = (name: string) => header.indexOf(norm(name));
    const hotelAt = header.findIndex((h) => h === "hotel" || h === "property");
    const has = (...names: string[]) => names.some((n) => at(n) >= 0);
    const supplementCols = has("extra bed", "baby cot");
    const bands = [1, 2, 3].filter((n) => has(`child ${n} from age`, `child ${n} under age`, `child ${n} sharing`, `child ${n} extra bed`));
    const cancelCols = has("cancel days", "cancel penalty %", "cancel basis");
    const stayCols = has("min stay from", "min stay to", "min nights");
    if (hotelAt >= 0 && (supplementCols || bands.length || cancelCols || stayCols)) {
      const supplements: Record<string, string>[] = [];
      const child: Record<string, string>[] = [];
      const rules: Record<string, string>[] = [];
      const meta: { tab: string; row: number; column: string | null; field: string | null }[][] = [[], [], []];
      const bad = (row: number, column: string, message: string) => errors.push({ tab: TAB.hotels, row, message: `${column}: ${message}` });
      const label = (name: string) => (hotels[headerAt] ?? [])[at(name)]?.trim() || name;

      for (let i = headerAt + 1; i < hotels.length; i++) {
        const line = hotels[i] ?? [];
        if (blank(line) || isNote(line)) continue;
        const row = i + 1;
        const hotel = (line[hotelAt] ?? "").trim();
        if (hotel === "") continue; // the Hotels tab itself reports a row with no hotel
        const val = (name: string) => (at(name) >= 0 ? (line[at(name)] ?? "").trim() : "");
        const from = (tab: number, column: string | null, field: string | null) => meta[tab]!.push({ tab: TAB.hotels, row, column, field });

        for (const [name, kind] of [["extra bed", "EXTRA_BED"], ["baby cot", "BABY_COT"]] as const) {
          if (val(name) === "") continue;
          supplements.push({ Hotel: hotel, Kind: kind, Amount: val(name), Unit: "PER_NIGHT", Compulsory: "no" });
          from(0, label(name), "Amount");
        }

        for (const n of bands) {
          const ageFrom = val(`child ${n} from age`);
          const ageTo = val(`child ${n} under age`);
          const sharing = val(`child ${n} sharing`);
          const extra = val(`child ${n} extra bed`);
          if (!ageFrom && !ageTo && !sharing && !extra) continue;
          const column = `Child ${n}`;
          if (!ageFrom || !ageTo) {
            bad(row, column, "give both the age from and the age the band is under (5 and 12 means ages 5 to 11).");
            continue;
          }
          if (!sharing && !extra) {
            bad(row, column, "give the charge when sharing a bed, with an extra bed, or both (FREE, 50% or an amount).");
            continue;
          }
          for (const [text, bed, name] of [[sharing, "SHARING", `child ${n} sharing`], [extra, "EXTRA_BED", `child ${n} extra bed`]] as const) {
            if (!text) continue;
            try {
              const c = chargeOf(text);
              child.push({ Hotel: hotel, "Applies to": "ACCOMMODATION", "Age from": ageFrom, "Age to": ageTo, "Bed arrangement": bed, Charge: c.charge, Percent: c.percent, Amount: c.amount });
              from(1, label(name), c.charge === "PERCENT" ? "Percent" : "Amount");
            } catch (e) {
              bad(row, label(name), e instanceof CellError ? e.message : String(e));
            }
          }
        }

        const days = val("cancel days");
        const percent = val("cancel penalty %");
        if (days || percent) {
          if (!days || !percent) bad(row, "Cancellation", "give both the days before arrival and the penalty percent.");
          else {
            rules.push({ Rule: "CANCELLATION", Hotel: hotel, "Within days": days, "Penalty percent": percent, "Penalty basis": val("cancel basis") });
            from(2, label("cancel days"), "Within days");
          }
        }
        const stayFrom = val("min stay from");
        const stayTo = val("min stay to");
        const nights = val("min nights");
        if (stayFrom || stayTo || nights) {
          if (!stayFrom || !stayTo || !nights) bad(row, "Minimum stay", "give the from date, the to date and the minimum nights.");
          else {
            rules.push({ Rule: "MIN_STAY", Hotel: hotel, From: stayFrom, To: stayTo, "Min nights": nights });
            from(2, label("min nights"), "Min nights");
          }
        }
      }

      const add = (tab: string, standard: string[], rows: Record<string, string>[], used: boolean, which: number) => {
        if (!used) return;
        const name = realName(tab) ?? tab;
        const { cells, firstNew } = appendTo(tabs[realName(tab) ?? ""], standard, rows);
        out[name] = cells;
        rows.forEach((_, k) => origin.set(key(tab, firstNew + k), meta[which]![k]!));
      };
      // the rules tab holds two kinds of rule: its meta is filled in the order the rows were added
      add(TAB.supplements, SUPPLEMENTS_HEADER, supplements, supplementCols, 0);
      add(TAB.childPolicy, CHILD_HEADER, child, bands.length > 0, 1);
      add(TAB.rules, RULES_HEADER, rules, cancelCols || stayCols, 2);
    }
  }
  return { tabs: out, origin, errors };
}

/** What a sheet error says, in the sheet's own terms: the row and column the person typed in. The same error from several cells of one row is said once. */
export function remapErrors(origin: Origin, errors: readonly SyncError[]): SyncError[] {
  const seen = new Set<string>();
  const out: SyncError[] = [];
  for (const e of errors) {
    const o = origin.get(key(e.tab, e.row));
    let mapped: SyncError = e;
    if (o) {
      const prefix = o.field ? `${o.field}: ` : null;
      mapped = { tab: o.tab, row: o.row, message: o.column && prefix && e.message.startsWith(prefix) ? `${o.column}: ${e.message.slice(prefix.length)}` : e.message };
    }
    const id = `${mapped.tab}|${mapped.row}|${mapped.message}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(mapped);
  }
  return out;
}

export type RateSheet = ParsedSheet & { origin: Origin; other: OtherSheet };

/** Read the sheet in either layout: the matrix layout is expanded first, the long layout passes through unchanged. */
export function parseRateSheet(tabs: RawTabs): RateSheet {
  const { tabs: long, origin, errors } = expandWide(tabs);
  const parsed = parseSheet(long);
  const other = parseOther(tabs);
  return { ...parsed, errors: [...remapErrors(origin, parsed.errors), ...errors, ...other.errors], origin, other };
}
