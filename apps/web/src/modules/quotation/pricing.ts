/**
 * The plan and the facts in, the quotation out (FR-9.3): every charge as its own line, the issues that stop it being
 * submitted, and the day-by-day itinerary. Pure: the facts come from facts.ts, the arithmetic from engine/.
 */
import { lkrToUsd, multiply, type Cents } from "@/modules/shared";
import { addDaysIso, EXTRA_MEAL_LABEL, GUIDE_TYPE_LABEL, guestCount, segmentOnDate, segmentsOf, tripDates, tripNights, TRANSPORT_COST_LABEL, type Plan } from "./plan";
import { chauffeurLimitIssue, checkPlan, mealPlanOf, outsideMealKm } from "./engine/rules";
import { buildItineraryDay, dayWindow, driveMinutes, type DayFacts, type ItineraryDay } from "./engine/itinerary";
import { computeTotals, type PromotionInput } from "./engine/totals";
import type { CostLine, Issue, PricedQuotation, StayNote } from "./engine/types";
import type { Facts } from "./facts";

export type MiscRow = {
  id: number;
  kind: "MISC" | "GUIDE_ACCOMMODATION";
  label: string;
  quantity: number;
  unitCents: Cents;
  rateSource: "CONFIGURED" | "MANUAL";
  note: string | null;
};

/** What the Manager (or Head Office) adds to a quotation: costs and extra distance. */
export type ManagerAdditions = { misc: readonly MiscRow[]; extraKm: number; extraKmNote: string | null };
export const NO_ADDITIONS: ManagerAdditions = { misc: [], extraKm: 0, extraKmNote: null };

export type Built = { priced: PricedQuotation; itinerary: ItineraryDay[] };

export function buildQuotation(plan: Plan, facts: Facts, additions: ManagerAdditions, now = new Date().toISOString()): Built {
  const misc = additions.misc;
  const lines: CostLine[] = [];
  const issues: Issue[] = [];
  const addIssue = (code: string, step: Issue["step"], severity: Issue["severity"], message: string) => issues.push({ code, step, severity, message });
  const usd = (lkrCents: Cents) => lkrToUsd(lkrCents, facts.settings.usdToLkr);
  const money = (m: { cents: Cents; currency: "USD" | "LKR" | "PERCENT" }) => (m.currency === "LKR" ? usd(m.cents) : m.cents);

  issues.push(...checkPlan(plan, { tukTukAttractionIds: new Set(facts.tukTukAttractionIds) }));
  const nights = tripNights(plan);
  const stayNotes: StayNote[] = [];
  const hasStays = plan.tripType !== "TRANSPORT_ONLY";
  const hasTransport = plan.tripType !== "ACCOMMODATION_ONLY";

  // ---- accommodation (FR-3), inclusions (FR-3.13)
  if (hasStays) {
    for (const stay of facts.stays) {
      const where = `${stay.destinationName}`;
      if (!stay.option || !stay.property) {
        addIssue(`stay_price_${stay.position}`, 3, "error", `The hotel chosen for ${where} cannot be priced: ${stay.failure ?? "unknown reason"}. Choose another.`);
        continue;
      }
      const property = stay.property;
      const rooms = stay.option.rooms;
      const note: StayNote = {
        position: stay.position,
        destination: stay.destinationName,
        property: property.name,
        propertyId: property.id,
        ...(stay.hotelDestination ? { hotelDestination: stay.hotelDestination } : {}),
        roomType: stay.option.roomName,
        checkIn: stay.segment.checkIn,
        checkOut: stay.segment.checkOut,
        nights: stay.segment.nights,
        taxIncluded: rooms[0]?.price.terms.taxIncluded ?? null,
        serviceChargeIncluded: rooms[0]?.price.terms.serviceChargeIncluded ?? null,
        cancellation: [...new Set(rooms.flatMap((r) => r.price.cancellation.map((c) => `${c.periodLabel ? `${c.periodLabel}: ` : ""}within ${c.withinDays} days ${c.penaltyPercent}% of ${c.penaltyBasis.toLowerCase().replaceAll("_", " ")}${c.note ? `. ${c.note}` : ""}`)))],
        rooms: [],
        restrictions: [],
        dietary: [],
        inclusions: stay.inclusions.filter((i) => i.chosen).map((i) => i.name),
      };
      rooms.forEach((r, ri) => {
        const people = `${r.adults} adult${r.adults === 1 ? "" : "s"}${r.childAges.length ? `, ${r.childAges.length} child${r.childAges.length === 1 ? "" : "ren"} (${r.childAges.join(", ")})` : ""}${r.infants ? `, ${r.infants} infant${r.infants === 1 ? "" : "s"}` : ""}`;
        const roomLabel = rooms.length > 1 ? `Room ${ri + 1} (${people})` : people;
        note.rooms.push({ label: roomLabel, explain: r.price.explain, warnings: r.price.warnings });
        for (const l of r.price.lines) {
          const currency = r.price.terms.currency;
          const unit = currency === "LKR" ? usd(l.unitCents) : l.unitCents;
          const total = currency === "LKR" ? usd(l.totalCents) : l.totalCents;
          lines.push({
            key: `stay-${stay.position}-${ri}-${lines.length}`,
            section: "ACCOMMODATION",
            label: `${property.name}: ${l.label}`,
            detail: [rooms.length > 1 ? roomLabel : null, l.note ?? null].filter(Boolean).join(". ") || undefined,
            quantity: l.quantity,
            unitCents: unit,
            costCents: total,
            taxable: false,
            day: stay.segment.checkIn,
          });
        }
        for (const w of r.price.warnings) addIssue(`stay_warn_${stay.position}_${ri}_${w.slice(0, 20)}`, 3, "warning", `${property.name}: ${w}`);
        for (const x of r.price.restrictions) {
          if (!note.restrictions.includes(x)) note.restrictions.push(x);
        }
      });
      for (const x of note.restrictions) addIssue(`stay_rule_${stay.position}`, 3, "warning", `${property.name}: ${x}`);
      for (const inc of stay.inclusions.filter((i) => i.chosen)) {
        lines.push({
          key: `inc-${stay.position}-${inc.id}`,
          section: "INCLUSIONS",
          label: `${property.name}: ${inc.name}`,
          detail: inc.costCents === null ? "Included at no extra cost" : "Charged once for the stay",
          quantity: 1,
          unitCents: inc.costCents ?? 0,
          costCents: inc.costCents ?? 0,
          taxable: false,
          day: stay.segment.checkIn,
        });
      }
      if (stay.dietary.missing.length) {
        const msg = `${property.name} cannot serve: ${stay.dietary.missing.join(", ")}.`;
        note.dietary.push(msg);
        addIssue(`diet_${stay.position}`, 4, "warning", `${msg} Choose another hotel or confirm with the hotel.`);
      }
      if (stay.dietary.onRequest.length) note.dietary.push(`${property.name} serves on request only: ${stay.dietary.onRequest.join(", ")}.`);
      stayNotes.push(note);
    }
  }

  // ---- the guide cost scheme (ADR 0052): the fee for each day of the tour, the accommodation for each night (only where the hotel gives no room, for the rows that say so)
  if (hasTransport) {
    const who = { DRIVER: "Driver", CHAUFFEUR: "Chauffeur Guide", NATIONAL: "National Guide" } as const;
    const rupees = (c: Cents) => `Rs ${(c / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
    for (const r of facts.guideCosts.rows) {
      if (r.kind === "FEE") {
        const days = facts.guideCosts.days;
        if (days <= 0) continue;
        lines.push({ key: `guide-${r.id}`, section: "GUIDE", label: `${who[r.person]} fee`, detail: `${days} tour day${days === 1 ? "" : "s"} at ${rupees(r.amountLkrCents)} a day`, quantity: days, unitCents: usd(r.amountLkrCents), costCents: usd(multiply(r.amountLkrCents, days)), taxable: false, day: plan.startDate ?? undefined });
        continue;
      }
      const charged = facts.guideCosts.stays.filter((s) => !r.onlyIfHotelLacks || !s.offersRoom);
      const nights = charged.reduce((sum, s) => sum + s.nights, 0);
      if (nights <= 0) continue;
      const where = r.onlyIfHotelLacks ? `; the hotel gives no room for the guide: ${charged.filter((s) => s.nights > 0).map((s) => s.hotelName ?? s.destinationName).join(", ")}` : "";
      lines.push({ key: `guide-${r.id}`, section: "GUIDE", label: `${who[r.person]} accommodation`, detail: `${nights} night${nights === 1 ? "" : "s"} at ${rupees(r.amountLkrCents)} a night${where}`, quantity: nights, unitCents: usd(r.amountLkrCents), costCents: usd(multiply(r.amountLkrCents, nights)), taxable: false, day: plan.startDate ?? undefined });
    }
  }

  // ---- the arrival day charges (ADR 0050): once each, on the first day
  for (const c of facts.arrival) {
    if (c.chargedCents === null) {
      // a warning, so the Agent can still send it for review: the Manager enters the amount there, and the quotation cannot be approved without it (service.ts)
      addIssue(`arrival_price_${c.id}`, plan.tripType === "TRANSPORT_ONLY" ? 6 : 4, "warning", `No price is set for ${c.name} on the arrival day. The Manager enters it when reviewing, or Head Office sets a default price. It is not in the price yet.`);
      continue;
    }
    lines.push({
      key: `arrival-${c.id}`,
      section: "ARRIVAL",
      label: `Arrival day: ${c.name}`,
      detail: [c.mandatory ? "Mandatory" : "Requested", c.managerCents !== null ? "amount set by the Manager" : ""].filter(Boolean).join("; "),
      quantity: 1,
      unitCents: c.chargedCents,
      costCents: c.chargedCents,
      taxable: false,
      day: plan.startDate ?? undefined,
    });
  }

  // ---- special requests of a group (ADR 0049): the package per person, the add-ons once or per person, from the venue's own rates
  if (hasStays && facts.specials.length) {
    // infants stay free; the package is charged for adults and kids
    const payers = plan.adults + plan.kidAges.length;
    const guestsText = `${payers} guest${payers === 1 ? "" : "s"}`;
    for (const sp of facts.specials) {
      const where = sp.venueName ? `${sp.eventName} at ${sp.venueName}` : sp.eventName;
      if (sp.venueProblem) {
        addIssue(`special_venue_${sp.entry.id}`, 4, "error", `${sp.eventName} on ${sp.entry.date}: ${sp.venueProblem}`);
        continue;
      }
      const charge = (key: string, label: string, detail: string, unit: { unitCents: Cents; per: "PERSON" | "EVENT" }) => {
        const quantity = unit.per === "PERSON" ? payers : 1;
        lines.push({ key, section: "SPECIAL", label, detail, quantity, unitCents: unit.unitCents, costCents: multiply(unit.unitCents, quantity), taxable: false, day: sp.entry.date });
      };
      if (!sp.package) {
        addIssue(`special_rate_${sp.entry.id}`, 4, "error", `No rate is set for ${where}. Ask Head Office to add it, or choose another place.`);
      } else {
        const detail = [sp.entry.date, sp.includes.length ? `includes ${sp.includes.join(", ")}` : "", sp.package.per === "PERSON" ? `per person for ${guestsText}` : "for the event"].filter(Boolean).join("; ");
        charge(`special-${sp.entry.id}`, where, detail, sp.package);
      }
      for (const a of sp.addOns) {
        if (!a.unit) addIssue(`special_addon_${sp.entry.id}_${a.id}`, 4, "error", `No rate is set for ${a.name} at ${sp.venueName ?? where}. Ask Head Office to add it, or untick it.`);
        else charge(`special-${sp.entry.id}-${a.id}`, `${a.name} (${sp.eventName})`, [sp.entry.date, a.unit.per === "PERSON" ? `per person for ${guestsText}` : "for the event"].join("; "), a.unit);
      }
    }
  }


  // ---- transport and guide (FR-5, FR-6)
  const tr = facts.transport;
  let totalKm = 0;
  if (hasTransport) {
    const guestsCount = guestCount(plan);
    if (guestsCount > 0) for (const i of tr.issues) addIssue(i.code, 6, i.code === "guide_compulsory" ? "warning" : "error", i.message);
    const chauffeur = chauffeurLimitIssue(tr.guideType, plan.adults, plan.kidAges.length);
    if (chauffeur) addIssue(chauffeur.code, 6, "warning", chauffeur.message);

    for (const leg of facts.legs) {
      // a drive through the places of the day's attractions (BIA to Pinnawala to Kandy, ADR 0055): each stretch is its own line
      if (leg.segments) {
        leg.segments.forEach((seg, i) => {
          if (seg.km === null) {
            addIssue(`leg_${leg.key}_${i}`, 6, "error", `No road distance is recorded between ${seg.fromName} and ${seg.toName}, on the drive ${leg.fromName} to ${leg.toName}. Ask Head Office to add it.`);
            return;
          }
          totalKm += seg.km;
          const rate = facts.vehicleRateByDate[leg.date];
          if (!tr.vehicle || !rate) {
            if (tr.vehicle) addIssue(`rate_${tr.vehicle.vehicleTypeId}`, 6, "error", `No per-kilometre rate is set for ${tr.vehicle.name}. Ask Head Office to add it.`);
            return;
          }
          lines.push({
            key: `leg-${leg.key}-${leg.date}-${i}`,
            section: "TRANSPORT",
            label: `${tr.vehicle.name}: ${seg.fromName} to ${seg.toName}`,
            detail: `${seg.km} km, on the drive ${leg.fromName} to ${leg.toName} through the places of the day's activities`,
            quantity: seg.km,
            unitCents: rate.currency === "LKR" ? usd(rate.cents) : rate.cents,
            costCents: rate.currency === "LKR" ? usd(multiply(rate.cents, seg.km)) : multiply(rate.cents, seg.km),
            taxable: false,
            day: leg.date,
          });
        });
        continue;
      }
      if (leg.km === null) {
        addIssue(`leg_${leg.key}`, 6, "error", `No road distance is recorded between ${leg.fromName} and ${leg.toName}. Enter it on the Transport step, or ask Head Office to add it.`);
        continue;
      }
      totalKm += leg.km;
      const rate = facts.vehicleRateByDate[leg.date];
      if (!tr.vehicle || !rate) {
        if (tr.vehicle) addIssue(`rate_${tr.vehicle.vehicleTypeId}`, 6, "error", `No per-kilometre rate is set for ${tr.vehicle.name}. Ask Head Office to add it.`);
        continue;
      }
      const cost = rate.currency === "LKR" ? usd(multiply(rate.cents, leg.km)) : multiply(rate.cents, leg.km);
      lines.push({
        key: `leg-${leg.key}-${leg.date}`,
        section: "TRANSPORT",
        label: `${tr.vehicle.name}: ${leg.fromName} to ${leg.toName}`,
        detail: `${leg.km} km${leg.source === "AGENT" ? " (distance entered by the Agent)" : ""}`,
        quantity: leg.km,
        unitCents: rate.currency === "LKR" ? usd(rate.cents) : rate.cents,
        costCents: cost,
        taxable: false,
        day: leg.date,
      });
    }
    // the default distances (ADR 0051): the drives to and from the airport that every tour has, costed like any other distance
    for (const d of facts.defaultDistances) {
      totalKm += d.km;
      const rate = facts.vehicleRateByDate[d.date];
      if (!tr.vehicle || !rate) {
        if (tr.vehicle) addIssue(`rate_${tr.vehicle.vehicleTypeId}`, 6, "error", `No per-kilometre rate is set for ${tr.vehicle.name}. Ask Head Office to add it.`);
        continue;
      }
      lines.push({
        key: `default-${d.id}`,
        section: "TRANSPORT",
        label: `${tr.vehicle.name}: ${d.fromName} to ${d.toName}`,
        detail: `${d.km} km, default distance`,
        quantity: d.km,
        unitCents: money(rate),
        costCents: money({ cents: multiply(rate.cents, d.km), currency: rate.currency }),
        taxable: false,
        day: d.date,
      });
    }
    // the distance driven for each city tour ticked (ADR 0053) and the trip to an attraction in another place (ADR 0055): on the day it is ticked, at the vehicle's per-kilometre rate
    for (const a of facts.activities) {
      if (a.distanceMissing) addIssue(`trip_${a.entry.id}`, 5, "error", `${a.distanceMissing} It is not in the price yet.`);
      const km = a.distanceKm ?? 0;
      if (km <= 0) continue;
      totalKm += km;
      const rate = facts.vehicleRateByDate[a.entry.date];
      if (!tr.vehicle || !rate) {
        if (tr.vehicle) addIssue(`rate_${tr.vehicle.vehicleTypeId}`, 6, "error", `No per-kilometre rate is set for ${tr.vehicle.name}. Ask Head Office to add it.`);
        continue;
      }
      lines.push({
        key: `activity-km-${a.entry.id}`,
        section: "TRANSPORT",
        label: `${tr.vehicle.name}: ${a.distanceLabel ?? a.name}`,
        detail: a.distanceDetail ?? `${km} km driven for the city tour`,
        quantity: km,
        unitCents: money(rate),
        costCents: money({ cents: multiply(rate.cents, km), currency: rate.currency }),
        taxable: false,
        day: a.entry.date,
      });
    }
    for (const e of plan.transport.extraKm) {
      if (e.km <= 0) continue;
      totalKm += e.km;
      const rate = facts.vehicleRateByDate[e.date];
      if (!tr.vehicle || !rate) {
        if (tr.vehicle) addIssue(`rate_${tr.vehicle.vehicleTypeId}`, 6, "error", `No per-kilometre rate is set for ${tr.vehicle.name}. Ask Head Office to add it.`);
        continue;
      }
      lines.push({
        key: `extra-km-${e.date}`,
        section: "TRANSPORT",
        label: `${tr.vehicle.name}: extra touring distance`,
        detail: `${e.km} km on ${e.date}`,
        quantity: e.km,
        unitCents: money(rate),
        costCents: money({ cents: multiply(rate.cents, e.km), currency: rate.currency }),
        taxable: false,
        day: e.date,
      });
    }

    // Extra distance added by the Manager: it adds to the total mileage and is costed at the vehicle's per-km rate
    if (additions.extraKm > 0 && tr.vehicle && plan.startDate) {
      const rate = facts.vehicleRateByDate[plan.startDate];
      totalKm += additions.extraKm;
      if (rate) {
        lines.push({
          key: "manager-extra-km",
          section: "TRANSPORT",
          label: `${tr.vehicle.name}: extra distance added by the Manager`,
          detail: [`${additions.extraKm} km`, additions.extraKmNote].filter(Boolean).join("; "),
          quantity: additions.extraKm,
          unitCents: money(rate),
          costCents: money({ cents: multiply(rate.cents, additions.extraKm), currency: rate.currency }),
          taxable: false,
        });
      }
    }

    // FR-4.7, FR-4.8, FR-5.5: the extra distance when meals are bought outside the hotel
    const outsideRate: { cents: Cents; currency: "LKR" | "USD" | "PERCENT" } | null =
      facts.settings.outsideRateLkrCents > 0 ? { cents: facts.settings.outsideRateLkrCents, currency: "LKR" } : facts.defaultKmRate;
    let warnedRate = false;
    if (hasStays) {
      for (const d of plan.days) {
        const km = outsideMealKm(d, facts.settings.outsideKm);
        if (km <= 0) continue;
        totalKm += km;
        if (!outsideRate || outsideRate.cents <= 0) {
          if (!warnedRate) addIssue("outside_rate", 6, "warning", "Meals outside the hotel add distance, but the per-kilometre rate for it is not set yet. It is costed at zero until Head Office sets it (FR-5.5).");
          warnedRate = true;
        }
        lines.push({
          key: `outside-${d.date}`,
          section: "EXTRA_MILEAGE",
          label: `Meals outside the hotel: +${km} km`,
          detail: d.extraMeals.length ? `${d.date}, ${d.extraMeals.map((m) => EXTRA_MEAL_LABEL[m].toLowerCase()).join(" and ")}` : `${d.date}, ${facts.mealPlanNames[mealPlanOf(d)] ?? mealPlanOf(d)}`,
          quantity: km,
          unitCents: outsideRate ? money(outsideRate) : 0,
          costCents: outsideRate && outsideRate.cents > 0 ? money({ cents: multiply(outsideRate.cents, km), currency: outsideRate.currency }) : 0,
          taxable: false,
          day: d.date,
        });
      }
    }

    // FR-5.4, FR-6.5: driver costs and trip expenses, added by the reviewer (ADR 0026); the guide's fee is a separate line from guest charges
    for (const c of plan.transport.costs) {
      const isGuide = c.kind === "GUIDE_FEE";
      lines.push({
        key: `cost-${c.id}`,
        section: isGuide ? "GUIDE" : "DRIVER_COSTS",
        label: c.label ? `${TRANSPORT_COST_LABEL[c.kind]}: ${c.label}` : TRANSPORT_COST_LABEL[c.kind],
        detail: "Added by the Manager",
        quantity: 1,
        unitCents: c.amountCents,
        costCents: c.amountCents,
        taxable: false,
      });
    }
  }

  // ---- activities (FR-7)
  for (const a of facts.activities) {
    if (a.failure && !a.coveredBy) {
      addIssue(`act_${a.entry.id}`, 5, "error", `${a.name}: ${a.failure}`);
      continue;
    }
    for (const n of a.notes) if (!a.coveredBy) addIssue(`act_note_${a.entry.id}_${n.slice(0, 15)}`, 5, "warning", `${a.name}: ${n}`);
    for (const l of a.lines) {
      const section = l.kind === "GUIDE" ? "GUIDE" : "ACTIVITIES";
      lines.push({
        key: `act-${a.entry.id}-${lines.length}`,
        section,
        label: l.label,
        detail: l.kind === "GUEST" || l.kind === "PACKAGE" || l.kind === "GROUP" ? a.method : l.kind === "JEEP" ? "Jeep hire is not taxed" : "The guide's own local rate; the guest entry tax does not apply",
        quantity: l.quantity,
        unitCents: l.unitCents,
        costCents: l.totalCents,
        taxable: l.taxable,
        day: a.entry.date,
      });
    }
    if (a.needsTukTuk && a.entry.tukTuk === "TUK_TUK") {
      if (a.tukTukFareCents === null) addIssue(`tuk_rate_${a.entry.id}`, 5, "error", `No Tuk Tuk fare is set for ${a.name}. Ask Head Office to add it, or choose walking.`);
      else {
        lines.push({ key: `tuk-${a.entry.id}`, section: "TUK_TUK", label: `Tuk Tuk transfer: ${a.name}`, quantity: 1, unitCents: a.tukTukFareCents, costCents: a.tukTukFareCents, taxable: false, day: a.entry.date });
      }
    }
    if (a.destinationId !== null && nights !== null && plan.startDate) {
      const seg = segmentOnDate(segmentsOf(plan), a.entry.date);
      if (seg && seg.destinationId !== a.destinationId) {
        const onMoveDay = facts.legs.some((l) => l.role === "MOVE" && l.date === a.entry.date && (l.fromId === a.destinationId || l.toId === a.destinationId));
        if (!onMoveDay) addIssue(`act_place_${a.entry.id}`, 5, "warning", `${a.name} is in ${a.destinationName}, but the group is in ${facts.destinationNames[seg.destinationId] ?? "another destination"} that day.`);
      }
    }
    if (nights !== null && plan.startDate && (a.entry.date < plan.startDate || a.entry.date > addDaysIso(plan.startDate, nights))) {
      addIssue(`act_date_${a.entry.id}`, 5, "error", `${a.name} is on ${a.entry.date}, outside the trip dates.`);
    }
  }
  for (const date of facts.closedRestaurantDays) addIssue(`restaurant_${date}`, 4, "warning", `The restaurant chosen for ${date} is closed that day (FR-4.5). Choose another.`);

  // ---- Manager-added costs (FR-18, FR-6.6)
  for (const m of misc) {
    lines.push({
      key: `misc-${m.id}`,
      section: m.kind === "GUIDE_ACCOMMODATION" ? "GUIDE" : "MISC",
      label: m.label,
      detail: [m.kind === "GUIDE_ACCOMMODATION" ? "Added by the Manager (National Guide accommodation)" : "Added by the Manager", m.rateSource === "MANUAL" ? "amount entered by hand" : "configured rate", m.note].filter(Boolean).join("; "),
      quantity: m.quantity,
      unitCents: m.unitCents,
      costCents: multiply(m.unitCents, m.quantity),
      taxable: false,
    });
  }

  // ---- promotion (FR-19)
  let promotion: PromotionInput | null = null;
  if (plan.promotionId) {
    const p = facts.promotion.ref;
    if (!p) addIssue("promotion", 7, "error", facts.promotion.reason ?? "The chosen promotion no longer applies.");
    else promotion = { id: p.id, name: p.name, type: p.type, percent: p.type === "PERCENTAGE" ? p.value / 100 : undefined, amountCents: p.type === "FIXED_AMOUNT" ? p.value : undefined, description: p.description };
  }

  // ---- the drives in the order they are driven (ADR 0053, 0055): the first default distances, then day by day the drives to a place and, right
  // after arriving, the distance of that place's city tour and other activities, then the last default distances. Only the route lines are moved,
  // among the positions they already hold.
  {
    const first = tripDates(plan)[0] ?? "";
    const last = tripDates(plan).slice(-1)[0] ?? "";
    const rank = (key: string): [string, number, number] | null => {
      if (key.startsWith("default-")) {
        const d = facts.defaultDistances.find((x) => key === `default-${x.id}`);
        return d ? [d.position === "START" ? first : last, d.position === "START" ? 0 : 4, facts.defaultDistances.indexOf(d)] : null;
      }
      if (key.startsWith("activity-km-")) {
        const a = facts.activities.find((x) => key === `activity-km-${x.entry.id}`);
        return a ? [a.entry.date, 2, plan.activities.indexOf(a.entry)] : null;
      }
      if (key.startsWith("leg-")) {
        const leg = facts.legs.find((l) => key.startsWith(`leg-${l.key}-${l.date}`));
        return leg ? [leg.date, leg.role === "DEPARTURE" ? 3 : 1, Number(key.split("-").pop())] : null;
      }
      return null;
    };
    const slots = lines.flatMap((l, i) => {
      const r = rank(l.key);
      return r ? [{ i, l, r }] : [];
    });
    const sorted = [...slots].sort((a, b) => a.r[0].localeCompare(b.r[0]) || a.r[1] - b.r[1] || (Number.isNaN(a.r[2]) || Number.isNaN(b.r[2]) ? 0 : a.r[2] - b.r[2]));
    slots.forEach((slot, n) => {
      lines[slot.i] = sorted[n]!.l;
    });
  }

  // ---- itinerary (FR-8.1) and what fits (FR-2.5, FR-2.6, FR-7.2)
  const itinerary = buildItinerary(plan, facts);
  // The cap on one day's driving (Settings > Quotations, 420 km to start): an error, so it has to be fixed before the quotation is sent.
  for (const day of itinerary) {
    if (day.totalKm > facts.settings.maxKmPerDay) {
      addIssue(`max_km_${day.date}`, 2, "error", `Day ${day.dayNumber} (${day.date}) is ${day.totalKm} km of driving, over the ${facts.settings.maxKmPerDay} km a day limit. Add a night on the way, choose a nearer stop, or remove the extra distance.`);
    }
  }
  for (const day of itinerary) {
    for (const id of day.notFitting) {
      const act = facts.activities.find((a) => a.entry.id === id);
      addIssue(`fit_${id}`, 5, "warning", `${act?.name ?? "An activity"} on ${day.date} may not fit in the time available${day.dayNumber === 1 ? " after the flight arrives" : day.dayNumber === itinerary.length ? " before the flight leaves" : ""} (FR-2.6).`);
    }
  }

  const totals = computeTotals({ lines, markupPercent: plan.markupPercent ?? facts.settings.defaultMarkup, taxPercent: facts.settings.taxPercent, promotion });
  const complete = !issues.some((i) => i.severity === "error");
  return {
    priced: {
      ...totals,
      computedAt: now,
      usdToLkr: facts.settings.usdToLkr,
      issues: dedupe(issues),
      complete,
      stays: stayNotes,
      itinerary,
      summary: {
        nights,
        season: facts.seasonName,
        guests: guestCount(plan),
        seats: hasTransport ? tr.seats : null,
        vehicle: hasTransport ? tr.vehicle?.name ?? null : null,
        guideType: hasTransport ? GUIDE_TYPE_LABEL[tr.guideType] : null,
        totalKm: Math.round(totalKm * 10) / 10,
      },
    },
    itinerary,
  };
}

function dedupe(issues: Issue[]): Issue[] {
  const seen = new Set<string>();
  return issues.filter((i) => {
    const k = `${i.code}|${i.message}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** The day-by-day itinerary for a plan (empty until the dates are set). */
export function buildItinerary(plan: Plan, facts: Facts): ItineraryDay[] {
  const dates = tripDates(plan);
  if (!dates.length) return [];
  const segments = segmentsOf(plan);
  const hasStays = plan.tripType !== "TRANSPORT_ONLY";
  const times = flightTimes(plan, facts);
  const arrivalLeg = facts.legs.find((l) => l.role === "ARRIVAL");
  const departureLeg = facts.legs.find((l) => l.role === "DEPARTURE");
  const transferMin = (leg: typeof arrivalLeg) => (leg && leg.km !== null ? driveMinutes(leg.km, leg.minutes) : 0);
  const guide = plan.tripType === "ACCOMMODATION_ONLY" ? null : GUIDE_TYPE_LABEL[facts.transport.guideType];
  const vehicle = plan.tripType === "ACCOMMODATION_ONLY" ? null : facts.transport.vehicle?.name ?? null;

  return dates.map((date, i) => {
    const isFirst = i === 0;
    const isLast = i === dates.length - 1;
    const seg = segmentOnDate(segments, date);
    const stay = seg ? facts.stays.find((s) => s.position === seg.position) : undefined;
    const previousStay = seg && seg.position > 0 ? facts.stays.find((s) => s.position === seg.position - 1) : undefined;
    const moveLeg = facts.legs.find((l) => l.role === "MOVE" && l.date === date);
    const day = plan.days.find((d) => d.date === date);
    const planCode = hasStays && !isLast ? mealPlanOf(day) : null;
    const outsideKm = hasStays && day ? outsideMealKm(day, facts.settings.outsideKm) : 0;
    const extraKm = plan.transport.extraKm.filter((e) => e.date === date).reduce((s, e) => s + e.km, 0);
    const checkOutProperty = isLast ? stay?.property : seg && date === seg.checkIn ? previousStay?.property : undefined;
    const facts_: DayFacts = {
      date,
      dayNumber: i + 1,
      isFirst,
      isLast,
      locationName: seg ? facts.destinationNames[seg.destinationId] ?? "" : "",
      arrivalTime: isFirst ? times.arrival : null,
      arrivalAssumed: isFirst && times.arrivalAssumed,
      arrivalTransferMin: isFirst ? transferMin(arrivalLeg) : 0,
      arrivalKm: isFirst ? (arrivalLeg?.km ?? 0) : 0,
      departureTime: isLast ? times.departure : null,
      departureAssumed: isLast && times.departureAssumed,
      departureTransferMin: isLast ? transferMin(departureLeg) : 0,
      departureKm: isLast ? (departureLeg?.km ?? 0) : 0,
      move: moveLeg && moveLeg.km !== null ? { fromName: moveLeg.fromName, km: moveLeg.km, minutes: driveMinutes(moveLeg.km, moveLeg.minutes) } : null,
      checkOutOf: checkOutProperty ? { name: checkOutProperty.name, time: checkOutProperty.checkOutTime } : null,
      checkInTo: stay?.property && seg && date === seg.checkIn ? { name: stay.property.name, time: stay.property.checkInTime } : null,
      mealPlan: planCode,
      mealPlanName: planCode ? facts.mealPlanNames[planCode] ?? planCode : null,
      outsideKm,
      defaultKm: facts.defaultDistances.filter((d) => d.date === date).reduce((s, d) => s + d.km, 0),
      cityTourKm: plan.tripType === "ACCOMMODATION_ONLY" ? 0 : facts.activities.filter((a) => a.entry.date === date).reduce((s, a) => s + (a.distanceKm ?? 0), 0),
      outsideMeal: day?.extraMeals.length ? day.extraMeals.map((m) => EXTRA_MEAL_LABEL[m].toLowerCase()).join(" and ") : null,
      specials: facts.specials
        .filter((sp) => sp.entry.date === date && !sp.venueProblem)
        .map((sp) => `${sp.eventName}${sp.venueName ? ` at ${sp.venueName}` : ""}${sp.includes.length ? `, includes ${sp.includes.join(" and ").toLowerCase()}` : ""}${sp.addOns.length ? `; add-ons: ${sp.addOns.map((a) => a.name).join(", ")}` : ""}`),
      extraKm,
      activities: facts.activities.filter((a) => a.entry.date === date && !a.coveredBy).map((a) => ({ id: a.entry.id, name: a.name, minutes: a.minutes, note: a.stopsNote ? a.stopsNote : a.needsTukTuk ? (a.entry.tukTuk === "TUK_TUK" ? "by Tuk Tuk" : a.entry.tukTuk === "WALK" ? "on foot" : undefined) : undefined, details: a.details?.length ? a.details : undefined })),
      guide,
      vehicle,
      agentNote: plan.dayNotes.find((n) => n.date === date)?.note,
    };
    return buildItineraryDay(facts_);
  });
}

/** The flight times a day is planned with: the plan's own, or (for a trip with transport) the Settings' standard times while none is entered (ADR 0035). */
function flightTimes(plan: Plan, facts: Facts) {
  const transport = plan.tripType !== "ACCOMMODATION_ONLY";
  return {
    arrival: plan.arrival.time ?? (transport ? facts.settings.assumedArrival : null),
    arrivalAssumed: transport && !plan.arrival.time,
    departure: plan.departure.time ?? (transport ? facts.settings.assumedDeparture : null),
    departureAssumed: transport && !plan.departure.time,
  };
}

/** For suggestions: the time window of a date, so activities that cannot fit can be marked (FR-2.6). */
export function windowForDate(plan: Plan, facts: Facts, date: string) {
  const dates = tripDates(plan);
  const i = dates.indexOf(date);
  if (i < 0) return null;
  const arrivalLeg = facts.legs.find((l) => l.role === "ARRIVAL");
  const departureLeg = facts.legs.find((l) => l.role === "DEPARTURE");
  const moveLeg = facts.legs.find((l) => l.role === "MOVE" && l.date === date);
  const times = flightTimes(plan, facts);
  const minutes = (leg: typeof arrivalLeg) => (leg && leg.km !== null ? driveMinutes(leg.km, leg.minutes) : 0);
  return dayWindow({
    isFirst: i === 0,
    isLast: i === dates.length - 1,
    arrivalTime: i === 0 ? times.arrival : null,
    arrivalTransferMin: i === 0 ? minutes(arrivalLeg) : 0,
    departureTime: i === dates.length - 1 ? times.departure : null,
    departureTransferMin: i === dates.length - 1 ? minutes(departureLeg) : 0,
    move: moveLeg && moveLeg.km !== null ? { fromName: moveLeg.fromName, km: moveLeg.km, minutes: driveMinutes(moveLeg.km, moveLeg.minutes) } : null,
  });
}
