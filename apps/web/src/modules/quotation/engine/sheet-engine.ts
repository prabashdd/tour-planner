/**
 * The costing sheet's formulas (docs/costing-sheet-analysis.md), as pure functions. Cell references in the comments are the
 * Excel sheet's, so a Manager can check a number against the sheet they know.
 *
 * Like Excel, the sheet works in ordinary decimals and shows two places. It meets the quotation's whole-cent money (ADR 0003)
 * at one point only: `sheetLines`, which turns the per-person price into cents once, half away from zero, and splits it into
 * lines that add up exactly.
 *
 * The sheet's slips are not reproduced (the mini-coach VAT, the fixed markup that never reached the price); the Excel cells
 * that carry them are named in the analysis note.
 */
import type { Cents } from "@/modules/shared";
import type { Sheet, SheetVehicle, Overridable } from "../sheet";
import type { PricedLine, Section } from "./types";

export type SheetColumn = {
  vehicleId: string;
  name: string;
  /** Rows 7 to 13 and 14, in rupees, for one vehicle. */
  kmCost: number;
  dayRate: number;
  guide: number;
  driver: number;
  assistant: number;
  misc: number;
  other: number;
  perVehicle: number;
  count: number;
  transportCost: number;
  guideAccom: number;
  jeepBoat: number;
  highway: number;
  /** Row 21. */
  totalLkr: number;
  pax: number;
  /** Rows 25 and 27. */
  ppLkr: number;
  ppUsd: number;
  /** Row 29: transport per person with its VAT. */
  transportPp: number;
  /** Rows 30 to 33. */
  accommodationPp: number;
  entrancePp: number;
  othersPp: number;
  costPp: number;
  /** Rows 35, 36, 38: the fixed markup, the percent markup, and both with VAT. */
  markupFixed: number;
  markupPercentAmount: number;
  markupWithVat: number;
  /** Row 40: the selling price per person, twin share. */
  sellPp: number;
  /** Rows 42, 43, 45, 46. */
  singleSupplement: number;
  totalSingle: number;
  tripleReduction: number;
  totalTriple: number;
  /** Rows 48 to 54: the tour leader's single room and entrance fees shared across the group. */
  leaderCost: number;
  leaderShare: number;
  withLeader: number;
  /** The same price for a child: the child's room and meals and entrance fees, the same transport and others. */
  childAccommodationPp: number;
  childEntrancePp: number;
  childCostPp: number;
  childMarkupWithVat: number;
  childSellPp: number;
  /** The cost rows the Manager typed over. */
  overridden: Overridable[];
  warnings: string[];
};

export type SheetResult = {
  totalKm: number;
  tripDays: number;
  /** Rows 30 to 35 of the left block. */
  rooms: {
    /** What a child adds over the nights, and a child's total with its share of the meals. */
    childRoomTotal: number;
    childPp: number;
    sglTotal: number;
    dblTotal: number;
    tplTotal: number;
    breakfastTotal: number;
    lunchTotal: number;
    dinnerTotal: number;
    mealsPp: number;
    sglPp: number;
    dblPp: number;
    tplPp: number;
    singleSupplement: number;
    tripleReduction: number;
  };
  guideAccomLkr: number;
  entrance: { lines: { label: string; usd: number }[]; total: number; withFactor: number; childWithFactor: number };
  columns: SheetColumn[];
  /** The option the quotation is priced on, if one is chosen. */
  selected: SheetColumn | null;
};

export type SheetOptions = {
  /** Paying guests: what a vehicle option that has no guest count of its own is spread over. */
  persons?: number;
  /** False for an accommodation-only trip: no vehicle, no transport cost. */
  transport?: boolean;
  /** False for a transport-only trip: no hotel rows are costed. */
  accommodation?: boolean;
  /** Kilometres a Manager added to the whole trip in review: counted with the day rows, so every vehicle option is costed on them. */
  extraKm?: number;
};

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

/** The synthetic column an accommodation-only trip is priced on. */
export const NO_TRANSPORT_ID = "none";

export function computeSheet(sheet: Sheet, options: SheetOptions = {}): SheetResult {
  const withTransport = options.transport !== false;
  const withHotels = options.accommodation !== false;
  const days = sheet.days;
  const totalKm = Math.round((sum(days.map((d) => d.km)) + Math.max(0, options.extraKm ?? 0)) * 100) / 100; // D31 (two places: 105.1 + 40 + 56 + 150.2 is 351.3, not 351.29999999999995)
  const tripDays = sheet.tripDays || days.length; // P5
  const guideAccomLkr = sum(days.map((d) => d.guideAccomLkr)); // M33

  // Left block, rows 30 to 35
  const sglTotal = sum(days.map((d) => d.sgl)); // G30
  const dblTotal = sum(days.map((d) => d.dbl)); // H30
  const tplTotal = sum(days.map((d) => d.tpl)); // I30
  const breakfastTotal = sum(days.map((d) => d.breakfast)); // J30
  const lunchTotal = sum(days.map((d) => d.lunch)); // K30
  const dinnerTotal = sum(days.map((d) => d.dinner)); // L30
  const mealsPp = breakfastTotal + lunchTotal + dinnerTotal; // J32
  const hotel = withHotels ? 1 : 0;
  const sglPp = (sglTotal + mealsPp) * hotel; // G33 = G31 + J32, G31 = G30
  const dblPp = (dblTotal / 2 + mealsPp) * hotel; // H33 = H31 + J32, H31 = H30 / 2
  const tplPp = (tplTotal / 3 + mealsPp) * hotel; // I33 = I31 + J32, I31 = I30 / 3
  const singleSupplement = sglPp - dblPp; // G34
  const tripleReduction = dblPp - tplPp; // G35

  // Entrance block, rows 40 to 58
  const lines = sheet.entrance.map((e) => ({ label: e.label, usd: e.currency === "USD" ? e.amount : e.amount / (e.rate ?? sheet.usdToLkr) })); // G
  const entranceTotal = sum(lines.map((l) => l.usd)); // G57
  const entranceWithFactor = entranceTotal * sheet.entranceFactor; // D58

  const childRoomTotal = sum(days.map((d) => d.child));
  const childPp = (childRoomTotal + (mealsPp * sheet.childMealsPercent) / 100) * hotel;
  const childWithFactor = (entranceWithFactor * sheet.childEntrancePercent) / 100;
  const rooms = { childRoomTotal, childPp, sglTotal, dblTotal, tplTotal, breakfastTotal, lunchTotal, dinnerTotal, mealsPp, sglPp, dblPp, tplPp, singleSupplement, tripleReduction };
  const shared = { sheet, totalKm, tripDays, guideAccomLkr, entrancePp: entranceWithFactor, childEntrancePp: childWithFactor, rooms, persons: options.persons ?? 0 };

  const columns: SheetColumn[] = [];
  if (!withTransport) columns.push(bareColumn(shared));
  else for (const v of sheet.vehicles) columns.push(vehicleColumn(v, shared));

  const selected = withTransport ? (columns.find((c) => c.vehicleId === sheet.selectedVehicleId) ?? null) : (columns[0] ?? null);
  return { totalKm, tripDays, rooms, guideAccomLkr, entrance: { lines, total: entranceTotal, withFactor: entranceWithFactor, childWithFactor }, columns, selected };
}

type Shared = { sheet: Sheet; totalKm: number; tripDays: number; guideAccomLkr: number; entrancePp: number; childEntrancePp: number; rooms: SheetResult["rooms"]; persons: number };

/** Rows 29 onward, the part every column shares once it has a transport cost per person. */
function priceColumn(base: Pick<SheetColumn, "vehicleId" | "name" | "pax" | "overridden" | "warnings"> & Partial<SheetColumn>, transportPpUsd: number, s: Shared): SheetColumn {
  const { sheet, rooms } = s;
  const transportPp = transportPpUsd * (1 + sheet.vatTransportPercent / 100); // Q29 = Q27 + Q27 * O29
  const accommodationPp = rooms.dblPp; // Q30 = H33
  const entrancePp = s.entrancePp; // Q31 = P31 = D58
  const othersPp = sheet.othersPp; // Q32 = P32
  const costPp = transportPp + accommodationPp + entrancePp + othersPp; // Q33 = SUM(Q29:Q32)
  const markupPercentAmount = (costPp * sheet.markupPercent) / 100; // Q36 = Q33 * P36 / 100
  const markupFixed = sheet.markupFixed; // Q35 = P35 (the sheet never added it; here it is)
  const markupWithVat = (markupPercentAmount + markupFixed) * (1 + sheet.vatMarkupPercent / 100); // Q38 = Q36 + Q36 * O38
  const sellPp = costPp + markupWithVat; // Q40 = Q33 + Q38
  const totalSingle = sellPp + rooms.singleSupplement; // Q43 = Q40 + Q42
  const totalTriple = sellPp - rooms.tripleReduction; // Q46 = Q40 - Q45
  const leaderCost = rooms.sglPp + s.entrancePp; // Q50 = Q48 + Q49, Q48 = G33, Q49 = D58
  const leaderShare = base.pax > 0 ? leaderCost / base.pax : 0; // Q52 = Q50 / Q51
  const withLeader = sellPp + leaderShare; // Q54 = Q52 + Q40
  // A child: its own room and meals and entrance fees, the same transport and others, the same markup rule.
  const childAccommodationPp = rooms.childPp;
  const childEntrancePp = s.childEntrancePp;
  const childCostPp = transportPp + childAccommodationPp + childEntrancePp + othersPp;
  const childMarkupWithVat = ((childCostPp * sheet.markupPercent) / 100 + markupFixed) * (1 + sheet.vatMarkupPercent / 100);
  const childSellPp = childCostPp + childMarkupWithVat;
  return {
    kmCost: 0, dayRate: 0, guide: 0, driver: 0, assistant: 0, misc: 0, other: 0, perVehicle: 0, count: 1, transportCost: 0, guideAccom: 0, jeepBoat: 0, highway: 0, totalLkr: 0, ppLkr: 0, ppUsd: 0,
    ...base,
    transportPp,
    accommodationPp,
    entrancePp,
    othersPp,
    costPp,
    markupFixed,
    markupPercentAmount,
    markupWithVat,
    sellPp,
    singleSupplement: rooms.singleSupplement,
    totalSingle,
    tripleReduction: rooms.tripleReduction,
    totalTriple,
    leaderCost,
    leaderShare,
    withLeader,
    childAccommodationPp,
    childEntrancePp,
    childCostPp,
    childMarkupWithVat,
    childSellPp,
  };
}

function bareColumn(s: Shared): SheetColumn {
  return priceColumn({ vehicleId: NO_TRANSPORT_ID, name: "No transport", pax: 0, overridden: [], warnings: [] }, 0, s);
}

function vehicleColumn(v: SheetVehicle, s: Shared): SheetColumn {
  const { sheet, totalKm, tripDays, guideAccomLkr } = s;
  const pax = v.pax > 0 ? v.pax : s.persons; // row 23: typed, or all the paying guests
  const count = v.count > 0 ? v.count : v.capacity ? Math.max(1, Math.ceil(pax / v.capacity)) : 1; // row 15: typed, or what the seats need
  const overridden: Overridable[] = [];
  const cell = (key: Overridable, formula: number): number => {
    const typed = v.overrides[key];
    if (typed === undefined) return formula;
    overridden.push(key);
    return typed;
  };
  const kmCost = cell("kmCost", totalKm * v.perKm); // Q7 = P7 * Q5
  const dayRate = cell("dayRate", v.uses.dayRate ? sheet.dayRateLkr * tripDays : 0); // U8 = P8 * P5
  const guide = cell("guide", v.uses.guide ? sheet.guideRateLkr * (v.guideDays ?? tripDays) : 0); // Q9 = P9 * P5 (V9: P6)
  const driver = cell("driver", v.uses.driver ? sheet.driverRateLkr * tripDays : 0); // U10 = P10 * P5
  const assistant = cell("assistant", v.uses.assistant ? sheet.assistantRateLkr * tripDays : 0); // U11 = P11 * P5
  const misc = cell("misc", v.miscLkr); // Q12
  const other = cell("other", sheet.otherTransportLkr * v.otherMultiplier); // R13 = P13 * n
  const perVehicle = kmCost + dayRate + guide + driver + assistant + misc + other; // Q14 = SUM(Q7:Q13)
  const transportCost = perVehicle * count; // Q17 = Q14 * Q15
  const guideAccom = cell("guideAccom", v.uses.guideAccom ? guideAccomLkr : 0); // U18 = P18 = M33
  const jeepBoat = cell("jeepBoat", sheet.jeepBoatLkr); // Q19 = P19
  const highway = cell("highway", sheet.highwayLkr); // Q20
  const totalLkr = transportCost + guideAccom + jeepBoat + highway; // Q21 = SUM(Q17:Q20)
  const ppLkr = pax > 0 ? totalLkr / pax : 0; // Q25 = Q21 / Q23
  const ppUsd = ppLkr / sheet.usdToLkr; // Q27 = Q25 / Q26

  const warnings: string[] = [];
  if (pax < 1) warnings.push("Enter how many guests share this vehicle.");
  if (v.capacity !== null && pax > v.capacity * count) warnings.push(`${pax} guests do not fit in ${count} vehicle${count === 1 ? "" : "s"} of ${v.capacity} seats.`);
  if (totalKm > 0 && v.perKm <= 0 && v.overrides.kmCost === undefined) warnings.push("No rate per kilometre.");

  const column = priceColumn({ vehicleId: v.id, name: v.name, pax, overridden, warnings, kmCost, dayRate, guide, driver, assistant, misc, other, perVehicle, count, transportCost, guideAccom, jeepBoat, highway, totalLkr, ppLkr, ppUsd }, ppUsd, s);
  return column;
}

// ---------------------------------------------------------------------------------------------------------------------
// The quotation: the per-person price as whole-cent lines
// ---------------------------------------------------------------------------------------------------------------------

/** Whole cents, half away from zero. The small epsilon keeps 565.645 (stored a hair below) rounding the way Excel shows it. */
export function toCents(dollars: number): Cents {
  const c = Math.round(Math.abs(dollars) * 100 + 1e-7);
  return dollars < 0 ? -c : c;
}

/** Split `total` across weights so the parts add to it exactly (largest remainder). */
export function splitCents(total: Cents, weights: readonly number[]): Cents[] {
  const sumWeights = sum(weights);
  if (!weights.length) return [];
  if (sumWeights <= 0) return weights.map((_, i) => (i === 0 ? total : 0));
  const exact = weights.map((w) => (total * w) / sumWeights);
  const parts = exact.map((x) => Math.floor(x));
  let left = total - sum(parts);
  const order = exact.map((x, i) => ({ i, r: x - Math.floor(x) })).sort((a, b) => b.r - a.r);
  for (let k = 0; left > 0 && k < order.length; k++, left--) parts[order[k]!.i]! += 1;
  return parts;
}

export type SheetParty = {
  /** Guests who pay (adults and children). */
  persons: number;
  /** How many of them are children: they pay the child price (their own room and meal share and entrance fees). */
  children?: number;
};

export type SheetPricing = {
  lines: PricedLine[];
  /** The price per adult in cents, twin share, after markup, tax and the tour leader's share. */
  perPersonCents: Cents;
  /** The price per child in cents, with the same transport and others; 0 when no child travels. */
  perChildCents: Cents;
  costCents: Cents;
  markupCents: Cents;
  totalCents: Cents;
  /** The markup as a share of cost, counting a fixed markup: what the review rule looks at. */
  effectiveMarkupPercent: number;
};

type Part = { key: string; section: Section; label: string; detail: string; cost: Cents; sell: Cents };

/**
 * The selected option as quotation lines: hotels and meals, transport (VAT included), entrance fees and other costs, each with the
 * markup (and its VAT) built in as the client expects, then the single supplement and triple reduction for the rooming. Adults and
 * children each get their own price; a line the two share (transport, others) is one line. The lines add up to exactly the price
 * per adult times the adults plus the price per child times the children, plus the supplements.
 */
export function sheetLines(result: SheetResult, sheet: Sheet, party: SheetParty): SheetPricing {
  const col = result.selected;
  const persons = Math.max(0, party.persons);
  const children = Math.min(Math.max(0, party.children ?? 0), persons);
  const adults = persons - children;
  const empty: SheetPricing = { lines: [], perPersonCents: 0, perChildCents: 0, costCents: 0, markupCents: 0, totalCents: 0, effectiveMarkupPercent: sheet.markupPercent };
  if (!col) return empty;

  const percent = sheet.markupPercent / 100;
  const vat = 1 + sheet.vatMarkupPercent / 100;
  const transportDetail = `${result.totalKm} km, ${col.count} vehicle${col.count === 1 ? "" : "s"}, shared by ${col.pax} guest${col.pax === 1 ? "" : "s"}${sheet.vatTransportPercent ? `, ${sheet.vatTransportPercent}% VAT included` : ""}`;

  /** One price per person for a group: each part rounded to cents, the markup in it, and the group's total tied to the sheet's price. */
  function group(accommodation: number, entrance: number, sellPp: number, forChild: boolean): Part[] {
    const defs = [
      { key: "sheet-accommodation", section: "ACCOMMODATION" as Section, label: "Hotels and meals", detail: forChild ? "Per child: the child's share of the room and meals" : "Per person, sharing a double room, meals as listed", value: accommodation },
      { key: "sheet-transport", section: "TRANSPORT" as Section, label: `Transport: ${col!.name}`, detail: transportDetail, value: col!.transportPp },
      { key: "sheet-entrance", section: "ACTIVITIES" as Section, label: "Entrance fees", detail: result.entrance.lines.map((l) => l.label).join(", ") || "Per person", value: entrance },
      { key: "sheet-others", section: "MISC" as Section, label: "Other costs per person", detail: "Per person", value: col!.othersPp },
    ].filter((d) => toCents(d.value) !== 0);
    // The percent markup follows each part; a fixed markup (with its VAT) goes on the first.
    const parts: Part[] = defs.map((d, i) => {
      const markup = d.value * percent * vat + (i === 0 ? sheet.markupFixed * vat : 0);
      return { key: d.key, section: d.section, label: d.label, detail: d.detail, cost: toCents(d.value), sell: toCents(d.value + markup) };
    });
    if (parts.length) parts[0]!.sell += toCents(sellPp) - sum(parts.map((p) => p.sell)); // rounding: the group's price is the sheet's
    return parts;
  }

  const adultParts = group(col.accommodationPp, col.entrancePp, col.sellPp, false);
  const childParts = children > 0 ? group(col.childAccommodationPp, col.childEntrancePp, col.childSellPp, true) : [];

  const lines: PricedLine[] = [];
  const push = (p: Part, quantity: number, key: string, label: string) =>
    lines.push({ key, section: p.section, label, detail: p.detail, quantity, unitCents: p.cost, costCents: p.cost * quantity, taxable: false, sellCents: p.sell * quantity });
  for (const a of adultParts) {
    const c = childParts.find((x) => x.key === a.key);
    if (c && c.cost === a.cost && c.sell === a.sell) push(a, persons, a.key, a.label); // the same for a child: one line
    else {
      if (adults > 0) push(a, adults, a.key, a.label);
      if (c && children > 0) push(c, children, `${a.key}-child`, `${c.label} (children)`);
    }
  }
  for (const c of childParts) {
    if (!adultParts.some((x) => x.key === c.key)) push(c, children, `${c.key}-child`, `${c.label} (children)`);
  }

  let perPersonCents = toCents(col.sellPp);
  const leaderCents = sheet.includeTourLeader && col.leaderShare > 0 ? toCents(col.leaderShare) : 0;
  if (leaderCents) {
    perPersonCents += leaderCents;
    lines.push({ key: "sheet-leader", section: "MISC", label: "Tour leader share", detail: "The leader's single room and entrance fees, shared across the group", quantity: persons, unitCents: leaderCents, costCents: leaderCents * persons, taxable: false, sellCents: leaderCents * persons });
  }
  const singles = Math.min(sheet.singles, adults);
  if (singles > 0 && col.singleSupplement !== 0) {
    const unit = toCents(col.singleSupplement);
    lines.push({ key: "sheet-single", section: "ACCOMMODATION", label: "Single room supplement", detail: `${singles} guest${singles === 1 ? "" : "s"} in a single room`, quantity: singles, unitCents: unit, costCents: unit * singles, taxable: false, sellCents: unit * singles });
  }
  const triples = Math.min(sheet.triples, adults);
  if (triples > 0 && col.tripleReduction !== 0) {
    const unit = -toCents(col.tripleReduction);
    lines.push({ key: "sheet-triple", section: "ACCOMMODATION", label: "Triple room reduction", detail: `${triples} guest${triples === 1 ? "" : "s"} sharing a triple room`, quantity: triples, unitCents: unit, costCents: unit * triples, taxable: false, sellCents: unit * triples });
  }

  const costCents = sum(lines.map((l) => l.costCents));
  const totalCents = sum(lines.map((l) => l.sellCents));
  const basis = col.costPp;
  const effective = basis > 0 ? ((col.markupPercentAmount + col.markupFixed) / basis) * 100 : sheet.markupPercent;
  return {
    lines,
    perPersonCents,
    perChildCents: children > 0 ? toCents(col.childSellPp) + leaderCents : 0,
    costCents,
    markupCents: totalCents - costCents,
    totalCents,
    effectiveMarkupPercent: Math.round(effective * 100) / 100,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// What is missing
// ---------------------------------------------------------------------------------------------------------------------

export type SheetIssue = { code: string; severity: "error" | "warning"; message: string };

/** What the sheet still needs before the quotation can be sent (the wizard's checks do not apply when the sheet prices it). */
export function sheetIssues(sheet: Sheet, result: SheetResult, input: { persons: number; tripType: string; children?: number }): SheetIssue[] {
  const out: SheetIssue[] = [];
  const stays = input.tripType !== "TRANSPORT_ONLY";
  const drives = input.tripType !== "ACCOMMODATION_ONLY";
  if (input.persons < 1) out.push({ code: "sheet_guests", severity: "error", message: "Say how many guests are travelling (the trip details)." });
  if (stays && !sheet.days.some((d) => d.dbl > 0 || d.sgl > 0 || d.tpl > 0)) out.push({ code: "sheet_nights", severity: "error", message: "Add the nights with a hotel rate to the sheet." });
  if (stays) {
    sheet.days.forEach((d, i) => {
      if (d.hotel && d.dbl <= 0) out.push({ code: "sheet_rate", severity: "warning", message: `Day ${d.label || i + 1} (${d.hotel}) has no double-room rate.` });
    });
  }
  if (drives) {
    if (!sheet.vehicles.length) out.push({ code: "sheet_vehicle", severity: "error", message: "Add at least one vehicle option to the sheet." });
    else if (!result.selected) out.push({ code: "sheet_vehicle", severity: "error", message: "Choose which vehicle option the quotation is priced on." });
    if (result.selected) {
      for (const w of result.selected.warnings) out.push({ code: "sheet_option", severity: w.startsWith("Enter") || w.startsWith("No rate") ? "error" : "warning", message: `${result.selected.name}: ${w}` });
      if (result.selected.pax > 0 && input.persons > 0 && result.selected.pax !== input.persons) {
        out.push({ code: "sheet_pax", severity: "warning", message: `The ${result.selected.name} cost is spread over ${result.selected.pax} guests but ${input.persons} are travelling.` });
      }
    }
    if (result.totalKm <= 0) out.push({ code: "sheet_km", severity: "warning", message: "No kilometres are entered, so transport costs only its fixed rows." });
  }
  if (stays && (input.children ?? 0) > 0 && !sheet.days.some((d) => d.child > 0)) {
    out.push({ code: "sheet_child", severity: "warning", message: "Children travel, but no child rate is on the day rows, so they pay nothing for the room (right only where the hotel lets them share free)." });
  }
  if (sheet.singles + sheet.triples > input.persons && input.persons > 0) out.push({ code: "sheet_rooming", severity: "error", message: "More guests are in single and triple rooms than are travelling." });
  if (result.selected && result.selected.sellPp <= 0) out.push({ code: "sheet_price", severity: "error", message: "The price per person is zero." });
  return out;
}
