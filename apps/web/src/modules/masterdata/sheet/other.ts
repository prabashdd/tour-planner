/**
 * The other rates in the sheet (ADR 0079): the attractions, vehicles, guides, arrival charges, group special requests and expressway tolls that sit beside the
 * hotels, so that every rate is updated from one workbook. Each is an optional tab: a tab that is missing leaves that kind of rate alone, and a blank cell or a
 * row left out never removes anything (only a hotel's rates are flagged when they go). Nothing here touches the database.
 *
 *  - Attractions: a grid, one row per attraction, a column for each fee (foreign, SAARC and local entry fee, child fee, group price, guide fee, jeep, Tuk Tuk).
 *  - Vehicles: the rate per km of a vehicle type, by season. Other costs: mileage, guide accommodation, miscellaneous costs, packages and promotion values.
 *  - Guide costs, Arrival charges: the amount of a line that already exists. Special requests: conference and gala dinner prices of hotels and restaurants.
 *  - Expressway tolls: the toll of a journey that is already held, for each vehicle category.
 */
import type { RateFamily } from "../schema";
import { SPECIAL_EVENTS, type SpecialEventCode } from "../special-events";
import { CellError, parseDate, parseMoney } from "./cells";
import { col, norm, oneOf, readTab, text, type RawTabs, type Spec, type SyncError } from "./parse";

export const OTHER_TAB = {
  attractions: "Attractions",
  vehicles: "Vehicles",
  costs: "Other costs",
  guideCosts: "Guide costs",
  arrival: "Arrival charges",
  special: "Special requests",
  tolls: "Expressway tolls",
} as const;

export type FeeClass = "LOCAL" | "SAARC" | "FOREIGN";
/** What a rate is about: the table its subject is looked up in (a name in the sheet becomes an id there). */
export type SubjectKind = "attraction" | "vehicle_type" | "destination" | "misc_cost_type" | "package" | "promotion" | "none";

/** One value of the generic versioned `rate` table, with where in the sheet it came from. `what` is how the change is described ("foreign entry fee"). */
export type OtherRate = {
  tab: string;
  row: number;
  /** The column the value was in, for the cell's own error message (grid tabs). */
  column: string | null;
  family: RateFamily;
  subjectKind: SubjectKind;
  subject: string | null;
  /** Names the attraction's place, to tell two attractions of one name apart. */
  destination: string | null;
  season: string | null;
  feeClass: FeeClass | null;
  kind: string | null;
  what: string;
  cents: number;
  from: string | null;
};
export type SpecialRow = { row: number; venueType: "HOTEL" | "RESTAURANT"; venue: string; event: SpecialEventCode; item: string | null; per: "PERSON" | "EVENT" | null; cents: number };
export type ArrivalRow = { row: number; name: string; cents: number };
export type GuideCostRow = { row: number; guideType: GuideCode; person: GuideCode; kind: "FEE" | "ACCOMMODATION"; cents: number };
export type TollRow = { row: number; entrance: string; exit: string; fees: { category: 1 | 2 | 3; cents: number; column: string }[] };
export type GuideCode = "DRIVER" | "CHAUFFEUR" | "NATIONAL";

export type OtherSheet = {
  /** The tabs of this group that the workbook has. */
  present: string[];
  rates: OtherRate[];
  special: SpecialRow[];
  arrival: ArrivalRow[];
  guideCosts: GuideCostRow[];
  tolls: TollRow[];
  errors: SyncError[];
};

// ---- the Attractions grid: each column is one rate of the attraction
type GridColumn = { names: string[]; family: RateFamily; kind: string | null; feeClass: FeeClass | null; what: string; label: string };
const ATTRACTION_COLUMNS: GridColumn[] = [
  { names: ["entry fee foreign", "foreign entry fee"], family: "ATTRACTION", kind: "GUEST_ENTRY_FEE", feeClass: "FOREIGN", what: "foreign entry fee", label: "Entry fee Foreign" },
  { names: ["entry fee saarc", "saarc entry fee"], family: "ATTRACTION", kind: "GUEST_ENTRY_FEE", feeClass: "SAARC", what: "SAARC entry fee", label: "Entry fee SAARC" },
  { names: ["entry fee local", "local entry fee"], family: "ATTRACTION", kind: "GUEST_ENTRY_FEE", feeClass: "LOCAL", what: "local entry fee", label: "Entry fee Local" },
  { names: ["child fee", "child entry fee"], family: "ATTRACTION", kind: "CHILD_DISCOUNT", feeClass: null, what: "child fee", label: "Child fee" },
  { names: ["group price", "group base"], family: "ATTRACTION", kind: "FIXED_GROUP_BASE", feeClass: null, what: "group price", label: "Group price" },
  { names: ["extra person"], family: "ATTRACTION", kind: "EXTRA_PERSON", feeClass: null, what: "extra person fee", label: "Extra person" },
  { names: ["guide fee", "guide entry fee"], family: "ATTRACTION", kind: "GUIDE_ENTRY_FEE", feeClass: null, what: "guide entry fee", label: "Guide fee" },
  { names: ["jeep hire", "jeep rate"], family: "ATTRACTION", kind: "JEEP_RATE", feeClass: null, what: "jeep hire", label: "Jeep hire" },
  { names: ["tuk tuk fare", "tuk tuk"], family: "TUK_TUK", kind: null, feeClass: null, what: "Tuk Tuk fare", label: "Tuk Tuk fare" },
];

/** A header as typed, without a unit in brackets: "Tuk Tuk fare (LKR)" is "tuk tuk fare". */
const headerKey = (h: string) => norm(h).replace(/\s*\([^)]*\)\s*$/, "");

// ---- readers of one cell
const FEE_CLASS = oneOf<FeeClass>("LOCAL", "SAARC", "FOREIGN");

const RATE_TYPES: Record<string, { family: RateFamily; subjectKind: SubjectKind; what: string }> = {
  "mileage rate": { family: "PER_KM_DEFAULT", subjectKind: "none", what: "mileage rate" },
  "mileage": { family: "PER_KM_DEFAULT", subjectKind: "none", what: "mileage rate" },
  "guide accommodation": { family: "GUIDE_ACCOMMODATION", subjectKind: "destination", what: "guide accommodation" },
  "national guide accommodation": { family: "GUIDE_ACCOMMODATION", subjectKind: "destination", what: "guide accommodation" },
  "miscellaneous cost": { family: "MISC_COST", subjectKind: "misc_cost_type", what: "cost" },
  "misc cost": { family: "MISC_COST", subjectKind: "misc_cost_type", what: "cost" },
  "site tour package": { family: "PACKAGE", subjectKind: "package", what: "price per person" },
  "package": { family: "PACKAGE", subjectKind: "package", what: "price per person" },
  "promotion value": { family: "PROMOTION_VALUE", subjectKind: "promotion", what: "value" },
  "promotion": { family: "PROMOTION_VALUE", subjectKind: "promotion", what: "value" },
};
const RATE_TYPE_NAMES = ["Mileage rate", "Guide accommodation", "Miscellaneous cost", "Site tour package", "Promotion value"];
const rateType = (s: string) => {
  const v = RATE_TYPES[norm(s)];
  if (!v) throw new CellError(`"${s.trim()}" must be one of ${RATE_TYPE_NAMES.join(", ")}`);
  return v;
};

const GUIDE_CODES: Record<string, GuideCode> = { driver: "DRIVER", chauffeur: "CHAUFFEUR", "chauffeur guide": "CHAUFFEUR", national: "NATIONAL", "national guide": "NATIONAL" };
const guideCode = (s: string): GuideCode => {
  const v = GUIDE_CODES[norm(s).replace(/[_-]+/g, " ")];
  if (!v) throw new CellError(`"${s.trim()}" must be one of Driver, Chauffeur guide, National guide`);
  return v;
};

const eventCode = (s: string): SpecialEventCode => {
  const v = norm(s).replace(/[_-]+/g, " ");
  const hit = SPECIAL_EVENTS.find((e) => norm(e.name) === v || norm(e.code).replace(/[_-]+/g, " ") === v);
  if (!hit) throw new CellError(`"${s.trim()}" must be one of ${SPECIAL_EVENTS.map((e) => e.name).join(", ")}`);
  return hit.code;
};

const charged = (s: string): "PERSON" | "EVENT" => {
  const v = norm(s).replace(/[_-]+/g, " ");
  if (["person", "per person", "pp", "each person"].includes(v)) return "PERSON";
  if (["event", "per event", "once", "once for the event", "once per event"].includes(v)) return "EVENT";
  throw new CellError(`"${s.trim()}" must be Per person or Once for the event`);
};

const SPECS = {
  vehicles: [
    col("vehicle", ["vehicle type", "vehicle"], text, true),
    col("season", ["season"], text),
    col("cents", ["rate per km", "rate per km (lkr)", "rate", "amount"], parseMoney, true),
    col("from", ["effective from", "from"], parseDate),
  ],
  costs: [
    col("rate", ["rate", "rate type", "type"], rateType, true),
    col("subject", ["for", "applies to"], text),
    col("season", ["season"], text),
    col("guests", ["guests", "nationality class"], FEE_CLASS),
    col("cents", ["amount"], parseMoney, true),
    col("from", ["effective from", "from"], parseDate),
  ],
  guideCosts: [
    col("choice", ["guide choice", "guide type"], guideCode, true),
    col("person", ["person", "paid to"], guideCode),
    col("kind", ["charge", "kind"], oneOf("FEE", "ACCOMMODATION"), true),
    col("cents", ["amount", "amount (lkr)"], parseMoney, true),
  ],
  arrival: [col("name", ["charge", "name"], text, true), col("cents", ["price", "price (usd)", "amount"], parseMoney, true)],
  special: [
    col("venueType", ["venue type"], oneOf("HOTEL", "RESTAURANT")),
    col("venue", ["venue", "hotel or restaurant", "hotel", "restaurant"], text, true),
    col("event", ["event"], eventCode, true),
    col("item", ["item", "package or add-on"], text),
    col("per", ["charged", "per"], charged),
    col("cents", ["amount", "amount (usd)"], parseMoney, true),
  ],
  tolls: [
    col("entrance", ["entrance", "from interchange"], text, true),
    col("exit", ["exit", "to interchange"], text, true),
    col("c1", ["category 1", "category 1 (lkr)", "category 01", "cat 1"], parseMoney),
    col("c2", ["category 2", "category 2 (lkr)", "category 02", "cat 2"], parseMoney),
    col("c3", ["category 3", "category 3 (lkr)", "category 03", "cat 3"], parseMoney),
  ],
} as const satisfies Record<string, Spec>;

type Rec = { row: number; v: Record<string, unknown> };
const opt = <T>(v: unknown): T | null => (v === undefined ? null : (v as T));

export function parseOther(tabs: RawTabs): OtherSheet {
  const errors: SyncError[] = [];
  const found = new Map(Object.keys(tabs).map((k) => [norm(k), k]));
  const present: string[] = [];
  const get = (tab: string) => {
    const real = found.get(norm(tab));
    if (!real) return null;
    present.push(tab);
    return tabs[real] ?? [];
  };
  const rows = (tab: string, spec: Spec): Rec[] => {
    const cells = get(tab);
    return cells ? readTab(tab, cells, errors, [], spec) : [];
  };
  const out: OtherSheet = { present, rates: [], special: [], arrival: [], guideCosts: [], tolls: [], errors };

  // ---- Attractions (grid)
  const attractions = get(OTHER_TAB.attractions);
  if (attractions) {
    const headerAt = attractions.findIndex((r) => r.some((c) => c.trim() !== ""));
    if (headerAt >= 0) {
      const header = (attractions[headerAt] ?? []).map(headerKey);
      const at = (...names: string[]) => header.findIndex((h) => names.includes(h));
      const nameAt = at("attraction", "attraction name");
      const placeAt = at("destination", "place");
      const fromAt = at("effective from", "from");
      if (nameAt < 0) errors.push({ tab: OTHER_TAB.attractions, row: headerAt + 1, message: 'Column "Attraction" is missing from the header row.' });
      else {
        const columns = ATTRACTION_COLUMNS.map((c) => ({ c, at: at(...c.names) })).filter((x) => x.at >= 0);
        for (let i = headerAt + 1; i < attractions.length; i++) {
          const line = attractions[i] ?? [];
          if (line.every((x) => x.trim() === "") || (line[0] ?? "").trim().startsWith("#")) continue;
          const name = (line[nameAt] ?? "").trim();
          if (name === "") {
            errors.push({ tab: OTHER_TAB.attractions, row: i + 1, message: '"Attraction" is empty.' });
            continue;
          }
          let from: string | null = null;
          if (fromAt >= 0 && (line[fromAt] ?? "").trim() !== "") {
            try {
              from = parseDate(line[fromAt]!);
            } catch (e) {
              errors.push({ tab: OTHER_TAB.attractions, row: i + 1, message: `Effective from: ${e instanceof CellError ? e.message : String(e)}` });
              continue;
            }
          }
          for (const { c, at: cellAt } of columns) {
            const raw = (line[cellAt] ?? "").trim();
            if (raw === "") continue;
            try {
              out.rates.push({
                tab: OTHER_TAB.attractions, row: i + 1, column: c.label, family: c.family, subjectKind: "attraction", subject: name, destination: placeAt >= 0 ? (line[placeAt] ?? "").trim() || null : null,
                season: null, feeClass: c.feeClass, kind: c.kind, what: c.what, cents: parseMoney(raw), from,
              });
            } catch (e) {
              errors.push({ tab: OTHER_TAB.attractions, row: i + 1, message: `${c.label}: ${e instanceof CellError ? e.message : String(e)}` });
            }
          }
        }
      }
    }
  }

  // ---- Vehicles
  for (const { row, v } of rows(OTHER_TAB.vehicles, SPECS.vehicles)) {
    out.rates.push({ tab: OTHER_TAB.vehicles, row, column: null, family: "VEHICLE_PER_KM", subjectKind: "vehicle_type", subject: v.vehicle as string, destination: null, season: opt(v.season), feeClass: null, kind: null, what: "rate per km", cents: v.cents as number, from: opt(v.from) });
  }

  // ---- Other costs
  for (const { row, v } of rows(OTHER_TAB.costs, SPECS.costs)) {
    const t = v.rate as { family: RateFamily; subjectKind: SubjectKind; what: string };
    const subject = opt<string>(v.subject);
    const bad = (message: string) => errors.push({ tab: OTHER_TAB.costs, row, message });
    if (t.subjectKind !== "none" && t.subjectKind !== "destination" && !subject) {
      bad(`"For" is empty: name the ${t.subjectKind === "misc_cost_type" ? "cost" : t.subjectKind === "package" ? "package" : "promotion"}.`);
      continue;
    }
    if (t.subjectKind === "none" && subject) {
      bad("The mileage rate is for no one thing: leave For blank.");
      continue;
    }
    if (v.season && t.family !== "GUIDE_ACCOMMODATION") {
      bad("Season applies only to guide accommodation: leave it blank for this rate.");
      continue;
    }
    if (v.guests && t.family !== "MISC_COST") {
      bad("Guests applies only to miscellaneous costs: leave it blank for this rate.");
      continue;
    }
    out.rates.push({ tab: OTHER_TAB.costs, row, column: null, family: t.family, subjectKind: t.subjectKind, subject, destination: null, season: opt(v.season), feeClass: opt<FeeClass>(v.guests), kind: null, what: t.what, cents: v.cents as number, from: opt(v.from) });
  }

  for (const { row, v } of rows(OTHER_TAB.guideCosts, SPECS.guideCosts)) {
    out.guideCosts.push({ row, guideType: v.choice as GuideCode, person: (v.person as GuideCode | undefined) ?? (v.choice as GuideCode), kind: v.kind as "FEE" | "ACCOMMODATION", cents: v.cents as number });
  }
  for (const { row, v } of rows(OTHER_TAB.arrival, SPECS.arrival)) out.arrival.push({ row, name: v.name as string, cents: v.cents as number });

  for (const { row, v } of rows(OTHER_TAB.special, SPECS.special)) {
    const item = opt<string>(v.item);
    out.special.push({
      row,
      venueType: (v.venueType as "HOTEL" | "RESTAURANT" | undefined) ?? "HOTEL",
      venue: v.venue as string,
      event: v.event as SpecialEventCode,
      item: item === null || /^(package|the package|event package)$/i.test(item.trim()) ? null : item,
      per: opt(v.per),
      cents: v.cents as number,
    });
  }

  for (const { row, v } of rows(OTHER_TAB.tolls, SPECS.tolls)) {
    const fees = ([[1, "c1", "Category 1"], [2, "c2", "Category 2"], [3, "c3", "Category 3"]] as const).flatMap(([category, key, column]) => (v[key] === undefined ? [] : [{ category, cents: v[key] as number, column }]));
    if (fees.length === 0) {
      errors.push({ tab: OTHER_TAB.tolls, row, message: "Give the toll of at least one vehicle category." });
      continue;
    }
    out.tolls.push({ row, entrance: v.entrance as string, exit: v.exit as string, fees });
  }

  return out;
}
