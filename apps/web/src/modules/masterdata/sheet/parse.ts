/**
 * Turn the raw cells of each sheet tab into typed rows, with the sheet row number kept for error messages.
 * One row per rate (long format). The first row of a tab is the header; column order does not matter, extra columns
 * (Checked, Comment...) are ignored. A row whose first cell starts with "#" is a note or example and is skipped.
 * Nothing here touches the database.
 */
import { CellError, parseBool, parseDate, parseInteger, parseMoney, parseNumber } from "./cells";

export type RawTabs = Record<string, string[][]>;

export type SyncError = { tab: string; row: number; message: string };

export const TAB = {
  hotels: "Hotels",
  periods: "Periods",
  rooms: "Rooms",
  rates: "Rates",
  supplements: "Supplements",
  childPolicy: "Child policy",
  rules: "Cancellation & stay",
} as const;

/** Tabs that must exist; the others are optional (a missing optional tab leaves that kind of data untouched). */
export const REQUIRED_TABS = [TAB.hotels, TAB.periods, TAB.rooms, TAB.rates] as const;

type Base = { row: number };
/** One row of the Hotels tab: how a hotel's rates are quoted. Status DRAFT keeps the hotel from being quoted. */
export type HotelRow = Base & {
  hotel: string; currency: "USD" | "LKR"; taxIncluded: boolean | null; serviceChargeIncluded: boolean | null; terms: string | null; status: "ACTIVE" | "DRAFT";
};
export type PeriodRow = Base & { hotel: string; label: string; from: string; to: string; market: string | null };
export type RoomRow = Base & {
  hotel: string; room: string; category: string | null; pricingUnit: "ROOM" | "UNIT" | null; units: number | null; maxTotal: number | null;
  maxAdults: number | null; maxChildren: number | null; maxExtraBeds: number | null; notes: string | null;
};
export type RateRow = Base & {
  hotel: string; period: string; room: string; mealPlan: string | null;
  occupancy: "SGL" | "DBL" | "TPL" | "UNIT"; cents: number; note: string | null;
};
export type SupplementRow = Base & {
  hotel: string; kind: string; label: string | null; cents: number; unit: "PER_NIGHT" | "PER_PERSON" | "PER_STAY";
  compulsory: boolean; appliesOn: string | null; note: string | null;
};
export type ChildPolicyRow = Base & {
  hotel: string; appliesTo: "ACCOMMODATION" | "MEALS"; ageFrom: number; ageTo: number; bed: string | null;
  mealPlan: string | null; charge: "FREE" | "PERCENT" | "FIXED"; percent: number | null; cents: number | null; note: string | null;
};
export type CancellationRow = Base & {
  type: "CANCELLATION"; hotel: string; period: string | null; withinDays: number; penaltyPercent: number; basis: string; note: string | null;
};
export type StayRuleRow = Base & { type: "MIN_STAY"; hotel: string; from: string; to: string; minNights: number; note: string | null };

export type ParsedSheet = {
  tabsPresent: string[];
  hotels: HotelRow[];
  periods: PeriodRow[];
  rooms: RoomRow[];
  rates: RateRow[];
  supplements: SupplementRow[];
  childPolicy: ChildPolicyRow[];
  cancellations: CancellationRow[];
  stayRules: StayRuleRow[];
  /** Rate rows that had an error in some cell but still say which rate they are: such a rate is "present", never flagged as gone. */
  brokenRates: Pick<RateRow, "row" | "hotel" | "period" | "room" | "mealPlan" | "occupancy">[];
  errors: SyncError[];
};

export type Col<T> = { key: string; names: string[]; required?: boolean; read: (text: string) => T };
export type Spec = readonly Col<unknown>[];

export const text = (s: string) => s.trim();
export const oneOf = <T extends string>(...allowed: T[]) => (s: string): T => {
  const v = s.trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (!(allowed as string[]).includes(v)) throw new CellError(`"${s.trim()}" must be one of ${allowed.join(", ")}`);
  return v as T;
};
export const col = <T>(key: string, names: string[], read: (s: string) => T, required = false): Col<T> => ({ key, names, read, required });

/** The other names hotels use for the same plan: European, Continental, Modified American and American Plan. */
const MEAL_PLAN_ALIASES: Record<string, string> = { EP: "RO", CP: "BB", MAP: "HB", AP: "FB" };

const MEAL_PLAN = (s: string) => {
  const v = s.trim().toUpperCase();
  if (!/^[A-Z]{2,3}$/.test(v)) throw new CellError(`"${s.trim()}" is not a meal plan code (RO, BB, HB, FB, AI, UAI)`);
  return MEAL_PLAN_ALIASES[v] ?? v;
};

const SPECS = {
  [TAB.hotels]: [
    col("hotel", ["hotel", "property"], text, true),
    col("currency", ["currency"], oneOf("USD", "LKR"), true),
    col("taxIncluded", ["tax included"], parseBool),
    col("serviceChargeIncluded", ["service charge included"], parseBool),
    col("terms", ["terms"], text),
    col("status", ["status"], oneOf("ACTIVE", "DRAFT")),
  ],
  [TAB.periods]: [
    col("hotel", ["hotel", "property"], text, true),
    col("label", ["period", "period label"], text, true),
    col("from", ["from", "valid from"], parseDate, true),
    col("to", ["to", "valid to"], parseDate, true),
    col("market", ["market"], (v: string) => v.trim().toUpperCase().replace(/[\s-]+/g, "_")),
  ],
  [TAB.rooms]: [
    col("hotel", ["hotel", "property"], text, true),
    col("room", ["room", "room type"], text, true),
    col("category", ["category"], text),
    col("pricingUnit", ["pricing unit", "priced per"], oneOf("ROOM", "UNIT")),
    col("units", ["units", "number of rooms"], parseInteger),
    col("maxTotal", ["max guests", "max total"], parseInteger),
    col("maxAdults", ["max adults"], parseInteger),
    col("maxChildren", ["max children"], parseInteger),
    col("maxExtraBeds", ["max extra beds"], parseInteger),
    col("notes", ["notes", "note"], text),
  ],
  [TAB.rates]: [
    col("hotel", ["hotel", "property"], text, true),
    col("period", ["period", "period label"], text, true),
    col("room", ["room", "room type"], text, true),
    col("mealPlan", ["meal plan"], MEAL_PLAN),
    col("occupancy", ["occupancy"], oneOf("SGL", "DBL", "TPL", "UNIT"), true),
    col("cents", ["amount", "rate"], parseMoney, true),
    col("note", ["note", "notes"], text),
  ],
  [TAB.supplements]: [
    col("hotel", ["hotel", "property"], text, true),
    col("kind", ["kind", "type"], oneOf("EXTRA_BED", "BABY_COT", "BREAKFAST", "LUNCH", "DINNER", "GALA_DINNER", "OTHER"), true),
    col("label", ["label", "description"], text),
    col("cents", ["amount"], parseMoney, true),
    col("unit", ["unit"], oneOf("PER_NIGHT", "PER_PERSON", "PER_STAY"), true),
    col("compulsory", ["compulsory"], parseBool),
    col("appliesOn", ["applies on", "date"], parseDate),
    col("note", ["note", "notes"], text),
  ],
  [TAB.childPolicy]: [
    col("hotel", ["hotel", "property"], text, true),
    col("appliesTo", ["applies to"], oneOf("ACCOMMODATION", "MEALS"), true),
    col("ageFrom", ["age from"], parseNumber, true),
    col("ageTo", ["age to", "age up to"], parseNumber, true),
    col("bed", ["bed arrangement", "bed"], oneOf("SHARING", "EXTRA_BED")),
    col("mealPlan", ["meal plan"], MEAL_PLAN),
    col("charge", ["charge"], oneOf("FREE", "PERCENT", "FIXED"), true),
    col("percent", ["percent", "percentage"], parseNumber),
    col("cents", ["amount"], parseMoney),
    col("note", ["note", "notes"], text),
  ],
  [TAB.rules]: [
    col("type", ["rule", "rule type", "type"], oneOf("CANCELLATION", "MIN_STAY"), true),
    col("hotel", ["hotel", "property"], text, true),
    col("period", ["period", "period label"], text),
    col("withinDays", ["within days", "days before arrival"], parseInteger),
    col("penaltyPercent", ["penalty percent", "penalty %"], parseNumber),
    col("basis", ["penalty basis", "basis"], text),
    col("from", ["from"], parseDate),
    col("to", ["to"], parseDate),
    col("minNights", ["min nights", "minimum nights"], parseInteger),
    col("note", ["note", "notes"], text),
  ],
} as const satisfies Record<string, Spec>;

const label = (c: Col<unknown>) => c.names[0]!.charAt(0).toUpperCase() + c.names[0]!.slice(1);
export const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Read one tab into records of {key: value} (undefined = blank cell), collecting cell errors by sheet row. */
export function readTab(
  tab: string,
  cells: string[][],
  errors: SyncError[],
  broken: { row: number; v: Record<string, unknown> }[],
  spec: Spec = SPECS[tab as keyof typeof SPECS],
): { row: number; v: Record<string, unknown> }[] {
  const headerAt = cells.findIndex((r) => r.some((c) => c.trim() !== ""));
  if (headerAt < 0) return [];
  const header = (cells[headerAt] ?? []).map(norm);
  const index = new Map<string, number>();
  for (const c of spec) {
    const at = header.findIndex((h) => c.names.includes(h));
    if (at >= 0) index.set(c.key, at);
    else if (c.required) {
      errors.push({ tab, row: headerAt + 1, message: `Column "${label(c)}" is missing from the header row.` });
    }
  }
  if (spec.some((c) => c.required && !index.has(c.key))) return [];

  const out: { row: number; v: Record<string, unknown> }[] = [];
  for (let i = headerAt + 1; i < cells.length; i++) {
    const line = cells[i] ?? [];
    if (line.every((c) => c.trim() === "")) continue;
    if ((line[0] ?? "").trim().startsWith("#")) continue;
    const v: Record<string, unknown> = {};
    let bad = false;
    for (const c of spec) {
      const at = index.get(c.key);
      const raw = at === undefined ? "" : (line[at] ?? "");
      if (raw.trim() === "") {
        if (c.required) {
          errors.push({ tab, row: i + 1, message: `"${label(c)}" is empty.` });
          bad = true;
        }
        continue;
      }
      try {
        v[c.key] = c.read(raw);
      } catch (e) {
        errors.push({ tab, row: i + 1, message: `${label(c)}: ${e instanceof CellError ? e.message : String(e)}` });
        bad = true;
      }
    }
    if (bad) broken.push({ row: i + 1, v });
    else out.push({ row: i + 1, v });
  }
  return out;
}

const orNull = <T>(v: T | undefined): T | null => (v === undefined ? null : v);

export function parseSheet(tabs: RawTabs): ParsedSheet {
  const errors: SyncError[] = [];
  // Tab names match ignoring case and spacing
  const found = new Map(Object.keys(tabs).map((k) => [norm(k), k]));
  const tabsPresent: string[] = [];
  const get = (tab: string) => {
    const real = found.get(norm(tab));
    if (!real) return null;
    tabsPresent.push(tab);
    return tabs[real] ?? [];
  };
  for (const required of REQUIRED_TABS) {
    if (!found.has(norm(required))) errors.push({ tab: required, row: 0, message: `The "${required}" tab is missing.` });
  }
  const brokenByTab = new Map<string, { row: number; v: Record<string, unknown> }[]>();
  const rows = (tab: string) => {
    const cells = get(tab);
    const broken: { row: number; v: Record<string, unknown> }[] = [];
    brokenByTab.set(tab, broken);
    return cells ? readTab(tab, cells, errors, broken) : [];
  };

  const hotels: HotelRow[] = rows(TAB.hotels).map(({ row, v }) => ({
    row,
    hotel: v.hotel as string,
    currency: v.currency as "USD" | "LKR",
    taxIncluded: orNull(v.taxIncluded as boolean | undefined),
    serviceChargeIncluded: orNull(v.serviceChargeIncluded as boolean | undefined),
    terms: orNull(v.terms as string | undefined),
    status: (v.status as HotelRow["status"] | undefined) ?? "ACTIVE",
  }));
  const periods: PeriodRow[] = rows(TAB.periods).map(({ row, v }) => ({ row, hotel: v.hotel as string, label: v.label as string, from: v.from as string, to: v.to as string, market: orNull(v.market as string | undefined) }));
  const rooms: RoomRow[] = rows(TAB.rooms).map(({ row, v }) => ({
    row,
    hotel: v.hotel as string,
    room: v.room as string,
    category: orNull(v.category as string | undefined),
    pricingUnit: orNull(v.pricingUnit as "ROOM" | "UNIT" | undefined),
    units: orNull(v.units as number | undefined),
    maxTotal: orNull(v.maxTotal as number | undefined),
    maxAdults: orNull(v.maxAdults as number | undefined),
    maxChildren: orNull(v.maxChildren as number | undefined),
    maxExtraBeds: orNull(v.maxExtraBeds as number | undefined),
    notes: orNull(v.notes as string | undefined),
  }));
  const rates: RateRow[] = rows(TAB.rates).map(({ row, v }) => ({
    row,
    hotel: v.hotel as string,
    period: v.period as string,
    room: v.room as string,
    mealPlan: orNull(v.mealPlan as string | undefined),
    occupancy: v.occupancy as RateRow["occupancy"],
    cents: v.cents as number,
    note: orNull(v.note as string | undefined),
  }));
  const supplements: SupplementRow[] = rows(TAB.supplements).map(({ row, v }) => ({
    row,
    hotel: v.hotel as string,
    kind: v.kind as string,
    label: orNull(v.label as string | undefined),
    cents: v.cents as number,
    unit: v.unit as SupplementRow["unit"],
    compulsory: (v.compulsory as boolean | undefined) ?? false,
    appliesOn: orNull(v.appliesOn as string | undefined),
    note: orNull(v.note as string | undefined),
  }));
  const childPolicy: ChildPolicyRow[] = [];
  for (const { row, v } of rows(TAB.childPolicy)) {
    const charge = v.charge as ChildPolicyRow["charge"];
    if (charge === "PERCENT" && v.percent === undefined) {
      errors.push({ tab: TAB.childPolicy, row, message: "Percent is needed when the charge is PERCENT." });
      continue;
    }
    if (charge === "FIXED" && v.cents === undefined) {
      errors.push({ tab: TAB.childPolicy, row, message: "Amount is needed when the charge is FIXED." });
      continue;
    }
    if ((v.ageTo as number) <= (v.ageFrom as number)) {
      errors.push({ tab: TAB.childPolicy, row, message: "Age to must be above age from." });
      continue;
    }
    childPolicy.push({
      row,
      hotel: v.hotel as string,
        appliesTo: v.appliesTo as ChildPolicyRow["appliesTo"],
      ageFrom: v.ageFrom as number,
      ageTo: v.ageTo as number,
      bed: orNull(v.bed as string | undefined),
      mealPlan: orNull(v.mealPlan as string | undefined),
      charge,
      percent: orNull(v.percent as number | undefined),
      cents: orNull(v.cents as number | undefined),
      note: orNull(v.note as string | undefined),
    });
  }
  const cancellations: CancellationRow[] = [];
  const stayRules: StayRuleRow[] = [];
  for (const { row, v } of rows(TAB.rules)) {
    if (v.type === "CANCELLATION") {
      if (v.withinDays === undefined || v.penaltyPercent === undefined) {
        errors.push({ tab: TAB.rules, row, message: "A cancellation rule needs Within days and Penalty percent." });
        continue;
      }
      cancellations.push({
        row,
        type: "CANCELLATION",
        hotel: v.hotel as string,
            period: orNull(v.period as string | undefined),
        withinDays: v.withinDays as number,
        penaltyPercent: v.penaltyPercent as number,
        basis: ((v.basis as string | undefined) ?? "WHOLE_STAY").toUpperCase().replace(/\s+/g, "_"),
        note: orNull(v.note as string | undefined),
      });
    } else {
      if (v.from === undefined || v.to === undefined || v.minNights === undefined) {
        errors.push({ tab: TAB.rules, row, message: "A minimum-stay rule needs From, To and Min nights." });
        continue;
      }
      stayRules.push({ row, type: "MIN_STAY", hotel: v.hotel as string, from: v.from as string, to: v.to as string, minNights: v.minNights as number, note: orNull(v.note as string | undefined) });
    }
  }

  const brokenRates = (brokenByTab.get(TAB.rates) ?? []).flatMap(({ row, v }) =>
    v.hotel && v.period && v.room && v.occupancy
      ? [{ row, hotel: v.hotel as string, period: v.period as string, room: v.room as string, mealPlan: orNull(v.mealPlan as string | undefined), occupancy: v.occupancy as RateRow["occupancy"] }]
      : [],
  );

  return { tabsPresent, hotels, periods, rooms, rates, supplements, childPolicy, cancellations, stayRules, brokenRates, errors };
}
