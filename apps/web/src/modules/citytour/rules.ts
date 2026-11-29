import type { Cents } from "@/modules/shared";

/**
 * City tours (ADR 0015): the shapes and the pure charging rules, safe in server and client code. Money is integer US cents.
 * What a guest pays at a stop follows the rules in Settings > City tours (`ChargeRules`), so a test needs no database.
 */

export type FeeClassKey = "FOREIGN" | "SAARC" | "LOCAL";
export type StopKind = "DEFAULT" | "ON_REQUEST";
export type ChargeKind = "ENTRANCE" | "TUK_TUK" | "ACTIVITY";

export const STOP_KIND_LABELS: Record<StopKind, string> = { DEFAULT: "Always", ON_REQUEST: "Only on request" };
export const CHARGE_KIND_LABELS: Record<ChargeKind, string> = { ENTRANCE: "Entrance fee", TUK_TUK: "Tuk Tuk fare", ACTIVITY: "Activity (boat, safari, ride)" };
export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;

/** An adult fee and a child fee. `null` = left blank: the rules say what a blank means. */
export type FeePair = { adult: Cents | null; child: Cents | null };

export type CityTourStop = {
  id: number;
  name: string;
  kind: StopKind;
  /** US cents per guest. FOREIGN's adult fee is always set (0 = free). */
  fees: { FOREIGN: { adult: Cents; child: Cents | null }; SAARC: FeePair; LOCAL: FeePair };
  /** A charge for each group of guests (a jeep, a boat), any nationality. */
  groupFeeCents: Cents | null;
  /** Guests per group for this stop; null = the system setting. */
  groupSize: number | null;
  /** The fees already include VAT, so the guest entry tax is not added. */
  taxIncluded: boolean;
  chargeKind: ChargeKind;
  /** The guest pays the entrance at the site: listed, not charged (a Tuk Tuk fare or group fee still is). */
  paidOnSite: boolean;
  /** Ticked when the tour is added (an on-request stop the Agent may untick). */
  preTicked: boolean;
  /** Calendar months (1-12) the stop can be visited; empty = all year. */
  seasonMonths: number[];
  notes: string | null;
  /** What the guests read about this stop in the itinerary. */
  itineraryText: string | null;
  /** Minutes at the stop; null = an equal share of the tour's length. */
  visitMinutes: number | null;
};

export type CityTourRef = {
  id: number;
  name: string;
  /** The main destination. */
  destinationId: number;
  destinationName: string;
  /** Every destination the tour is offered in, the main one first. */
  destinationIds: number[];
  destinationNames: string[];
  durationMinutes: number;
  /** The distance driven for the tour in km (ADR 0053); null when none is recorded. */
  distanceKm: number | null;
  description: string | null;
  agentNote: string | null;
  /** The opening and closing lines of the tour's mini itinerary. */
  introText: string | null;
  closingText: string | null;
  /** Calendar months (1-12) the tour runs; empty = all year. */
  seasonMonths: number[];
  active: boolean;
  /** Order in lists (lower first). */
  sort: number;
  stops: CityTourStop[];
};

/** The rules of Settings > City tours that decide what a blank fee means and how a group charge is counted. */
export type ChargeRules = {
  saarcBlankUsesForeign: boolean;
  localBlankIsFree: boolean;
  childBlankUsesAdult: boolean;
  groupSize: number;
  groupCountsChildren: boolean;
};

export const DEFAULT_CHARGE_RULES: ChargeRules = { saarcBlankUsesForeign: true, localBlankIsFree: true, childBlankUsesAdult: true, groupSize: 6, groupCountsChildren: true };

/** "November to April", "June, August" or "all year". */
export function monthsLabel(months: readonly number[]): string {
  const m = [...new Set(months)].filter((x) => x >= 1 && x <= 12).sort((a, b) => a - b);
  if (!m.length || m.length === 12) return "all year";
  const name = (n: number) => MONTH_NAMES[n - 1]!;
  // a run of consecutive months, also across the new year (November to April)
  for (let start = 0; start < m.length; start++) {
    const run = Array.from({ length: m.length }, (_, i) => ((m[start]! - 1 + i) % 12) + 1);
    if (run.every((x) => m.includes(x))) return m.length === 1 ? name(m[0]!) : `${name(run[0]!)} to ${name(run[run.length - 1]!)}`;
  }
  return m.map(name).join(", ");
}

/** True when the date's month is one of `months` (empty = every month). */
export function inSeason(months: readonly number[], isoDate: string): boolean {
  return months.length === 0 || months.includes(Number(isoDate.slice(5, 7)));
}

/**
 * What one guest of this nationality class pays at a stop: the adult and the child fee. A blank fee follows the rules (a blank SAARC fee is the Foreign
 * fee, a blank Local fee is free, a blank child fee is the adult fee). `null` = the stop cannot be priced yet because a rule says not to guess.
 */
export function resolveFees(stop: Pick<CityTourStop, "fees">, feeClass: FeeClassKey, rules: ChargeRules): { adult: Cents; child: Cents } | null {
  const f = stop.fees;
  const withChild = (adult: Cents, child: Cents | null): { adult: Cents; child: Cents } | null => {
    if (child !== null) return { adult, child };
    // a stop that is free for adults is free for children whatever the rule says
    return rules.childBlankUsesAdult || adult === 0 ? { adult, child: adult } : null;
  };
  if (feeClass === "FOREIGN") return withChild(f.FOREIGN.adult, f.FOREIGN.child);
  // a stop that is free for Foreign guests is free for everyone whose own fee is blank
  const freeForAll = f.FOREIGN.adult === 0 && (f.FOREIGN.child ?? 0) === 0;
  if (feeClass === "SAARC") {
    if (f.SAARC.adult === null && f.SAARC.child === null) return rules.saarcBlankUsesForeign ? withChild(f.FOREIGN.adult, f.FOREIGN.child) : freeForAll ? { adult: 0, child: 0 } : null;
    const adult = f.SAARC.adult ?? (rules.saarcBlankUsesForeign ? f.FOREIGN.adult : null);
    return adult === null ? null : withChild(adult, f.SAARC.child);
  }
  if (f.LOCAL.adult === null && f.LOCAL.child === null) return rules.localBlankIsFree || freeForAll ? { adult: 0, child: 0 } : null;
  const adult = f.LOCAL.adult ?? (rules.localBlankIsFree ? 0 : null);
  return adult === null ? null : withChild(adult, f.LOCAL.child);
}

export type Guests = { adults: number; kids: number };

/** One quotation line: GUEST = a per-guest fee, GROUP = a charge for each group of guests. */
export type ChargeLine = { stopId: number; label: string; kind: "GUEST" | "GROUP"; quantity: number; unitCents: Cents; taxable: boolean };

export type CityTourCharges = {
  /** The stops on this tour: every DEFAULT stop and the ON_REQUEST ones ticked, in order. */
  stops: CityTourStop[];
  /** What is charged: a line per stop and age that costs something, and a line per stop with a group charge. */
  lines: ChargeLine[];
  /** Stops on the tour that cost nothing. */
  freeStops: string[];
  /** Stops whose entrance the guest pays at the site (not charged here). */
  paidOnSite: string[];
  /** Stops that cost something but cannot be priced for this guest yet (a rule says not to guess a blank fee). */
  missing: string[];
  /** Stops on the tour that cannot be visited on this date. */
  outOfSeason: string[];
};

/** Guests per group for a stop: its own size, else the system setting. */
export const groupSizeOf = (stop: Pick<CityTourStop, "groupSize">, rules: ChargeRules): number => Math.max(1, stop.groupSize ?? rules.groupSize);

/**
 * What a city tour costs this group on a date (FR-7.11): each stop that costs something is its own line; free stops cost nothing; a stop out of
 * season is reported; an entrance the guest pays at the site is listed, not charged. Children pay their own fee; infants pay nothing and never count.
 */
export function cityTourCharges(
  tour: { stops: readonly CityTourStop[] },
  requestedStopIds: readonly number[],
  feeClass: FeeClassKey,
  guests: Guests,
  rules: ChargeRules,
  date: string,
): CityTourCharges {
  const asked = new Set(requestedStopIds);
  const onTour = tour.stops.filter((s) => s.kind === "DEFAULT" || asked.has(s.id));
  const out: CityTourCharges = { stops: [], lines: [], freeStops: [], paidOnSite: [], missing: [], outOfSeason: [] };
  for (const s of onTour) {
    if (!inSeason(s.seasonMonths, date)) {
      out.outOfSeason.push(s.name);
      continue;
    }
    out.stops.push(s);
    const lines: ChargeLine[] = [];
    const base = s.chargeKind === "TUK_TUK" ? `${s.name} (Tuk Tuk)` : s.name;
    const entrancePaidThere = s.paidOnSite;
    if (entrancePaidThere) out.paidOnSite.push(s.name);
    if (!(s.chargeKind === "ENTRANCE" && entrancePaidThere)) {
      const fee = resolveFees(s, feeClass, rules);
      if (fee === null) {
        out.missing.push(s.name);
        continue;
      }
      const taxable = !s.taxIncluded;
      if (fee.adult === fee.child) {
        const quantity = guests.adults + guests.kids;
        if (fee.adult > 0 && quantity > 0) lines.push({ stopId: s.id, label: base, kind: "GUEST", quantity, unitCents: fee.adult, taxable });
      } else {
        if (fee.adult > 0 && guests.adults > 0) lines.push({ stopId: s.id, label: guests.kids > 0 ? `${base}, adults` : base, kind: "GUEST", quantity: guests.adults, unitCents: fee.adult, taxable });
        if (fee.child > 0 && guests.kids > 0) lines.push({ stopId: s.id, label: `${base}, children`, kind: "GUEST", quantity: guests.kids, unitCents: fee.child, taxable });
      }
    }
    if (s.groupFeeCents !== null && s.groupFeeCents > 0) {
      const size = groupSizeOf(s, rules);
      const people = guests.adults + (rules.groupCountsChildren ? guests.kids : 0);
      const groups = Math.ceil(people / size);
      if (groups > 0) lines.push({ stopId: s.id, label: `${s.name}: ${groups} group${groups === 1 ? "" : "s"} of up to ${size}`, kind: "GROUP", quantity: groups, unitCents: s.groupFeeCents, taxable: !s.taxIncluded });
    }
    if (lines.length) out.lines.push(...lines);
    else if (!entrancePaidThere) out.freeStops.push(s.name);
  }
  return out;
}
