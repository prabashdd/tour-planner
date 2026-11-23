/**
 * Pure pricing of one room for a stay: no database, no clock. The hotel loader feeds it the facts of the matching
 * rates and it returns itemised lines with the reasons (FR-3.4 to FR-3.9: the child rule that was applied and why a
 * charge is, or is not, included must be displayed).
 *
 * Money is whole cents of the hotel's rate currency; each line is rounded on its own (see shared/money).
 */
import { multiply, percentOf, sum, type Cents } from "@/modules/shared";

export type Occupancy = "SGL" | "DBL" | "TPL" | "UNIT";

export type RoomFacts = {
  name: string;
  pricingUnit: "ROOM" | "UNIT";
  maxTotal: number | null;
  maxAdults: number | null;
  maxChildren: number | null;
  /** null = not stated; 0 = none; extra beds are only ever added on Single and Double occupancy. */
  maxExtraBeds: number | null;
};

export type PeriodRate = { periodId: number; mealPlan: string | null; occupancy: Occupancy; cents: Cents };

export type PeriodFacts = { id: number; label: string; validFrom: string; validTo: string };

export type SupplementFacts = {
  kind: string;
  label: string | null;
  cents: Cents;
  unit: string;
  compulsory: boolean;
  appliesOn: string | null;
};

export type HotelChildPolicy = {
  appliesTo: "ACCOMMODATION" | "MEALS";
  ageFrom: number;
  ageTo: number;
  bedArrangement: string | null;
  mealPlan: string | null;
  charge: "FREE" | "PERCENT" | "FIXED";
  percent: number | null;
  cents: Cents | null;
  note: string | null;
};

export type PropertyChildRule = {
  ageFrom: number;
  ageTo: number;
  bedArrangement: "SHARING" | "EXTRA_BED" | string;
  stayPolicy: "CHARGEABLE" | "COMPLIMENTARY" | "NOT_PERMITTED" | "SUBJECT_TO_AGE" | string;
  notes: string | null;
};

export type StayRule = { validFrom: string; validTo: string; minNights: number; note: string | null };

export type StayPricingInput = {
  /** The date of each night of the stay (check-in date up to the night before check-out). */
  nights: readonly string[];
  mealPlan: string;
  adults: number;
  /** Ages (0-11) of the children who are not infants. */
  childAges: readonly number[];
  infants: number;
  wantsBabyCot: boolean;
  room: RoomFacts;
  periods: readonly PeriodFacts[];
  rates: readonly PeriodRate[];
  supplements: readonly SupplementFacts[];
  hotelChildPolicy: readonly HotelChildPolicy[];
  propertyChildRules: readonly PropertyChildRule[];
  stayRules: readonly StayRule[];
  babyCot: string | null;
  /** Length of the whole stay when `nights` is only part of it (one meal-plan run); minimum-stay rules are checked against it. */
  stayLength?: number;
  /** Optional extra beds the Agent adds on top of what the child rule needs (FR-3.7): Single or Double rooms only. */
  extraBedsRequested?: number;
  /** False for the later runs of a stay split by meal plan, so stay-wide charges are made once. Default true. */
  chargeStayLevel?: boolean;
};

export type PriceLine = {
  kind: "ROOM" | "CHILD" | "EXTRA_BED" | "BABY_COT" | "SUPPLEMENT";
  label: string;
  quantity: number;
  unitCents: Cents;
  totalCents: Cents;
  note?: string;
};

export type StayPrice =
  | {
      ok: true;
      occupancy: Occupancy;
      lines: PriceLine[];
      totalCents: Cents;
      /** One sentence per decision taken, shown to the Agent before they confirm (FR-3.6). */
      explain: string[];
      /** Things Head Office or the Manager should look at; the price is still valid. */
      warnings: string[];
      /** Conditions of the hotel's rates that the stay breaks (minimum nights). */
      restrictions: string[];
    }
  | { ok: false; reason: string };

const fail = (reason: string): StayPrice => ({ ok: false, reason });

export function occupancyFor(adults: number, pricingUnit: "ROOM" | "UNIT"): Occupancy | null {
  if (pricingUnit === "UNIT") return "UNIT";
  if (adults === 1) return "SGL";
  if (adults === 2) return "DBL";
  if (adults === 3) return "TPL";
  return null;
}

/** Split the adults of a party across rooms: pairs share a Double, a leftover adult takes a Single. */
export function allocateAdults(adults: number): number[] {
  if (adults <= 0) return [];
  const rooms = Array<number>(Math.floor(adults / 2)).fill(2);
  if (adults % 2) rooms.push(1);
  return rooms;
}

const inPeriod = (night: string, p: { validFrom: string; validTo: string }) => night >= p.validFrom && night <= p.validTo;
const inAge = (age: number, from: number, to: number) => age >= from && age < to;

export function priceStay(input: StayPricingInput): StayPrice {
  const { room, nights } = input;
  if (nights.length < 1) return fail("A stay needs at least one night.");
  if (input.adults < 1) return fail("A room needs at least one adult.");
  const occupancy = occupancyFor(input.adults, room.pricingUnit);
  if (!occupancy) return fail("More than three adults cannot share one room; split the party across rooms.");

  const guests = input.adults + input.childAges.length;
  if (room.maxTotal !== null && guests > room.maxTotal) {
    return fail(`${room.name} takes at most ${room.maxTotal} guests (adults and children).`);
  }
  if (room.maxAdults !== null && input.adults > room.maxAdults) {
    return fail(`${room.name} takes at most ${room.maxAdults} adults.`);
  }

  const lines: PriceLine[] = [];
  const explain: string[] = [];
  const warnings: string[] = [];
  const restrictions: string[] = [];

  // ---- the room, night by night, grouped by period
  const wantedPlan = room.pricingUnit === "UNIT" ? null : input.mealPlan;
  const perPeriod = new Map<number, { period: PeriodFacts; nights: number; cents: Cents }>();
  for (const night of nights) {
    const period = input.periods.find((p) => inPeriod(night, p));
    if (!period) return fail(`The hotel has no rate period covering ${night}.`);
    const rate = input.rates.find((r) => r.periodId === period.id && r.occupancy === occupancy && r.mealPlan === wantedPlan);
    if (!rate) {
      return fail(
        room.pricingUnit === "UNIT"
          ? `No unit rate for ${period.label}.`
          : `No ${occupancy} rate on ${input.mealPlan} for ${period.label}.`,
      );
    }
    const entry = perPeriod.get(period.id) ?? { period, nights: 0, cents: rate.cents };
    entry.nights += 1;
    perPeriod.set(period.id, entry);
  }
  for (const { period, nights: n, cents } of perPeriod.values()) {
    lines.push({
      kind: "ROOM",
      label: room.pricingUnit === "UNIT" ? `${room.name} (whole unit), ${period.label}` : `${room.name} (${occupancy}, ${input.mealPlan}), ${period.label}`,
      quantity: n,
      unitCents: cents,
      totalCents: multiply(cents, n),
    });
  }

  // The adult per-person rate for child percentages: half the Double rate (or the Single rate when only that exists).
  const personRateFor = (night: string): Cents | null => {
    const period = input.periods.find((p) => inPeriod(night, p));
    if (!period) return null;
    const dbl = input.rates.find((r) => r.periodId === period.id && r.occupancy === "DBL" && r.mealPlan === wantedPlan);
    if (dbl) return Math.round(dbl.cents / 2);
    const sgl = input.rates.find((r) => r.periodId === period.id && r.occupancy === "SGL" && r.mealPlan === wantedPlan);
    return sgl ? sgl.cents : null;
  };

  // ---- children
  const extraBed = input.supplements.find((s) => s.kind === "EXTRA_BED");
  const childGroups = new Map<string, { age: number; count: number }>();
  for (const age of input.childAges) {
    const key = String(age);
    const g = childGroups.get(key) ?? { age, count: 0 };
    g.count += 1;
    childGroups.set(key, g);
  }
  let extraBedsUsed = 0;
  for (const { age, count } of childGroups.values()) {
    const rules = input.propertyChildRules.filter((r) => inAge(age, r.ageFrom, r.ageTo));
    const sharing = rules.find((r) => r.bedArrangement === "SHARING");
    const withBed = rules.find((r) => r.bedArrangement === "EXTRA_BED");
    const canShare = rules.length === 0 || (sharing ? sharing.stayPolicy !== "NOT_PERMITTED" : false);
    const canExtraBed =
      !!withBed && withBed.stayPolicy !== "NOT_PERMITTED" && occupancy !== "TPL" && occupancy !== "UNIT" && room.maxExtraBeds !== 0;

    let arrangement: "SHARING" | "EXTRA_BED";
    let rule: PropertyChildRule | undefined;
    if (canShare) {
      arrangement = "SHARING";
      rule = sharing;
    } else if (canExtraBed) {
      arrangement = "EXTRA_BED";
      rule = withBed;
    } else {
      return fail(
        rules.length
          ? `A child aged ${age} cannot stay in ${room.name}: the hotel does not allow sharing for that age and an extra bed is not possible here.`
          : `A child aged ${age} cannot stay in ${room.name}.`,
      );
    }
    if (arrangement === "EXTRA_BED") {
      extraBedsUsed += count;
      if (room.maxExtraBeds !== null && extraBedsUsed > room.maxExtraBeds) {
        return fail(`${room.name} allows at most ${room.maxExtraBeds} extra bed(s).`);
      }
    }

    const why = rule
      ? `Hotel rule for ages ${rule.ageFrom} to under ${rule.ageTo}: ${arrangement === "SHARING" ? "sharing the parents' bed" : "extra bed"}, ${rule.stayPolicy.toLowerCase().replaceAll("_", " ")}.`
      : `No hotel rule for age ${age}: sharing the parents' bed.`;

    // The charge for the child's stay
    const policy = input.hotelChildPolicy.find(
      (p) =>
        p.appliesTo === "ACCOMMODATION" &&
        inAge(age, p.ageFrom, p.ageTo) &&
        (p.bedArrangement === null || p.bedArrangement === arrangement) &&
        (p.mealPlan === null || p.mealPlan === input.mealPlan),
    );
    const free = rule?.stayPolicy === "COMPLIMENTARY";
    const label = `Child aged ${age} (${arrangement === "SHARING" ? "sharing" : "extra bed"})`;
    if (free) {
      explain.push(`${why} No charge for the child's stay.`);
    } else if (policy) {
      const note = policy.note ?? undefined;
      if (policy.charge === "FREE") {
        explain.push(`${why} The hotel's rates make this age free. ${policy.note ?? ""}`.trim());
      } else if (policy.charge === "PERCENT") {
        let total = 0;
        let unit = 0;
        for (const night of nights) {
          const person = personRateFor(night);
          if (person === null) return fail(`No per-person rate to apply the child percentage on ${night}.`);
          unit = percentOf(person, policy.percent ?? 0);
          total += unit * count;
        }
        lines.push({ kind: "CHILD", label, quantity: count * nights.length, unitCents: unit, totalCents: total, note });
        explain.push(`${why} The hotel's rates charge ${policy.percent}% of the adult per-person rate per night.`);
      } else {
        const unit = policy.cents ?? 0;
        lines.push({ kind: "CHILD", label, quantity: count * nights.length, unitCents: unit, totalCents: unit * count * nights.length, note });
        explain.push(`${why} The hotel's rates charge a fixed amount per child per night.`);
      }
    } else {
      // The hotel charges but the rates give no child rate: price as an adult sharing and flag it.
      let total = 0;
      let unit = 0;
      for (const night of nights) {
        const person = personRateFor(night);
        if (person === null) return fail(`No per-person rate to price a child on ${night}.`);
        unit = person;
        total += person * count;
      }
      lines.push({ kind: "CHILD", label, quantity: count * nights.length, unitCents: unit, totalCents: total, note: "Priced as an adult: the hotel's rates have no child rate." });
      warnings.push(`The hotel's rates have no child rate for age ${age}; the child is priced as an adult per-person rate. Check with the hotel.`);
      explain.push(`${why} No child rate in the hotel's rates, so the adult per-person rate is used.`);
    }

    if (arrangement === "EXTRA_BED") {
      if (extraBed) {
        lines.push({
          kind: "EXTRA_BED",
          label: extraBed.label ?? "Extra bed",
          quantity: count * nights.length,
          unitCents: extraBed.cents,
          totalCents: extraBed.cents * count * nights.length,
        });
      } else {
        warnings.push("An extra bed is needed but the hotel's rates list no extra-bed price.");
      }
    }
  }

  // ---- extra beds asked for by the Agent (FR-3.7)
  const requested = input.extraBedsRequested ?? 0;
  if (requested > 0) {
    if (occupancy === "TPL" || occupancy === "UNIT") {
      return fail("Extra beds can only be added to Single or Double rooms.");
    }
    if (room.maxExtraBeds !== null && extraBedsUsed + requested > room.maxExtraBeds) {
      return fail(room.maxExtraBeds === 0 ? `${room.name} does not allow extra beds.` : `${room.name} allows at most ${room.maxExtraBeds} extra bed(s).`);
    }
    if (extraBed) {
      lines.push({
        kind: "EXTRA_BED",
        label: `${extraBed.label ?? "Extra bed"} (requested)`,
        quantity: requested * nights.length,
        unitCents: extraBed.cents,
        totalCents: extraBed.cents * requested * nights.length,
      });
    } else {
      warnings.push("An extra bed was asked for but the hotel's rates list no extra-bed price.");
    }
    if (input.chargeStayLevel !== false) explain.push(`${requested} extra bed(s) added at the Agent's request.`);
  }

  // ---- infants and the baby cot
  if (input.infants > 0) {
    explain.push(`${input.infants} infant(s) under 2 stay free of charge in the parents' bed.`);
    if (input.wantsBabyCot) {
      const cot = input.supplements.find((s) => s.kind === "BABY_COT");
      if (input.babyCot === "NOT_AVAILABLE") {
        warnings.push("A baby cot was asked for but the hotel does not provide one.");
      } else if (input.babyCot === "CHARGEABLE" && cot && cot.cents > 0) {
        lines.push({ kind: "BABY_COT", label: cot.label ?? "Baby cot", quantity: nights.length, unitCents: cot.cents, totalCents: cot.cents * nights.length });
        explain.push("Baby cot is chargeable per night.");
      } else if (input.babyCot === "CHARGEABLE") {
        warnings.push("The hotel charges for a baby cot but the hotel's rates list no price.");
      } else if (input.babyCot === "ON_REQUEST") {
        explain.push("Baby cot is available on request (no charge listed).");
      } else {
        explain.push("Baby cot is complimentary.");
      }
    }
  }

  // ---- compulsory supplements that fall inside the stay (for example gala dinners)
  for (const s of input.supplements) {
    if (!s.compulsory) continue;
    if (s.appliesOn && !nights.includes(s.appliesOn)) continue;
    if (s.unit === "PER_PERSON") {
      if (!s.appliesOn && input.chargeStayLevel === false) continue; // already charged on the first run
      const people = input.adults + input.childAges.length;
      lines.push({ kind: "SUPPLEMENT", label: s.label ?? s.kind, quantity: people, unitCents: s.cents, totalCents: s.cents * people, note: "Compulsory" });
    } else {
      lines.push({ kind: "SUPPLEMENT", label: s.label ?? s.kind, quantity: nights.length, unitCents: s.cents, totalCents: s.cents * nights.length, note: "Compulsory" });
    }
  }

  // ---- the hotel's conditions
  for (const rule of input.stayRules) {
    const overlaps = nights.some((n) => n >= rule.validFrom && n <= rule.validTo);
    if (overlaps && (input.stayLength ?? nights.length) < rule.minNights) {
      restrictions.push(rule.note ?? `Minimum ${rule.minNights} nights from ${rule.validFrom} to ${rule.validTo}.`);
    }
  }

  return { ok: true, occupancy, lines, totalCents: sum(...lines.map((l) => l.totalCents)), explain, warnings, restrictions };
}
