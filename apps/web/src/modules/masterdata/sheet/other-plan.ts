/**
 * Compare the other rates of the sheet (other.ts) with what the database holds and decide what to do (no I/O, fully testable). The same rules as the hotels
 * where they apply: a row with a problem is reported by tab and row and skipped, everything else goes in; a changed rate closes the old one and opens a new one
 * (the generic rate table is versioned). What is not in the sheet is never touched: a blank cell or a missing row means "leave it as it is".
 */
import { normalName } from "../keys";
import { eventVenues, SPECIAL_EVENT_NAME } from "../special-events";
import type { RateFamily } from "../schema";
import type { OtherRate, OtherSheet } from "./other";
import type { DiffEntry } from "./plan";
import type { SyncError } from "./parse";

export type OtherSnapshot = {
  attractions: { id: number; name: string; destination: string }[];
  vehicleTypes: { id: number; name: string }[];
  destinations: { id: number; name: string }[];
  seasons: { id: number; code: string; name: string }[];
  miscTypes: { id: number; name: string }[];
  packages: { id: number; name: string }[];
  promotions: { id: number; name: string; type: string }[];
  /** The rates in force now (no end date): the ones a change closes. */
  rates: { id: number; family: string; subjectId: number | null; seasonId: number | null; feeClass: string | null; kind: string | null; cents: number; currency: string; effectiveFrom: string }[];
  hotels: { id: number; name: string; code: string | null; offersSpecial: boolean }[];
  restaurants: { id: number; name: string }[];
  specialItems: { id: number; name: string; kind: string; events: string[] }[];
  specialRates: { id: number; event: string; itemId: number | null; propertyId: number | null; restaurantId: number | null; per: string; cents: number }[];
  arrival: { id: number; name: string; cents: number | null }[];
  guideCosts: { id: number; guideType: string; person: string; kind: string; cents: number }[];
  trips: { id: number; entrance: string; exit: string; fees: { category: number; cents: number }[] }[];
};

export type OtherOp =
  | { t: "orate.set"; family: RateFamily; subjectId: number | null; seasonId: number | null; feeClass: string | null; kind: string | null; cents: number; currency: "USD" | "LKR" | "PERCENT"; from: string; openId: number | null; sameDay: boolean }
  | { t: "special.set"; id: number | null; data: { event: string; itemId: number | null; propertyId: number | null; restaurantId: number | null; per: "PERSON" | "EVENT"; cents: number } }
  | { t: "arrival.set"; id: number; cents: number }
  | { t: "guidecost.set"; id: number; cents: number }
  | { t: "toll.set"; tripId: number; fees: { category: number; cents: number }[] };

export type OtherPlan = { ops: OtherOp[]; diff: DiffEntry[]; errors: SyncError[]; counts: Record<string, number> };

const CURRENCY: Partial<Record<RateFamily, "USD" | "LKR">> = { VEHICLE_PER_KM: "LKR", PER_KM_DEFAULT: "LKR", GUIDE_ACCOMMODATION: "LKR", TUK_TUK: "LKR", ATTRACTION: "USD", MISC_COST: "USD", PACKAGE: "USD" };
const GROUP: Record<RateFamily, string> = {
  VEHICLE_PER_KM: "Vehicles", PER_KM_DEFAULT: "Mileage", GUIDE_ACCOMMODATION: "Guide accommodation", ATTRACTION: "Attractions", MISC_COST: "Miscellaneous costs", TUK_TUK: "Attractions", PACKAGE: "Site tour packages", PROMOTION_VALUE: "Promotions",
};

const money = (cents: number, currency: string) => (currency === "PERCENT" ? `${(cents / 100).toFixed(2)}%` : `${currency} ${(cents / 100).toFixed(2)}`);
const usd = (cents: number) => `USD ${(cents / 100).toFixed(2)}`;
const lkr = (cents: number) => `LKR ${(cents / 100).toFixed(2)}`;

export function planOther(sheet: OtherSheet, snap: OtherSnapshot, today: string): OtherPlan {
  const ops: OtherOp[] = [];
  const diff: DiffEntry[] = [];
  const errors: SyncError[] = [];
  const err = (tab: string, row: number, message: string) => errors.push({ tab, row, message });
  const note = (kind: DiffEntry["kind"], action: DiffEntry["action"], group: string, label: string, before?: string, after?: string) => diff.push({ kind, action, hotel: group, label, before, after });

  /** The one thing a name stands for, or null with the problem reported. */
  const find = <T extends { id: number; name: string }>(items: readonly T[], name: string, what: string, tab: string, row: number, extra?: (x: T) => boolean, hint = "") => {
    const key = normalName(name);
    const hits = items.filter((x) => normalName(x.name) === key && (extra ? extra(x) : true));
    if (hits.length === 1) return hits[0]!;
    err(tab, row, hits.length > 1 ? `${what} "${name}" matches more than one.${hint}` : `${what} "${name}" is not in the system. Check the spelling, or add it first.`);
    return null;
  };

  // ---------------------------------------------------------------- the generic versioned rates
  const open = new Map<string, (typeof snap.rates)[number]>();
  const keyOf = (family: string, subjectId: number | null, seasonId: number | null, feeClass: string | null, kind: string | null) => `${family}|${subjectId ?? ""}|${seasonId ?? ""}|${feeClass ?? ""}|${kind ?? ""}`;
  for (const r of snap.rates) {
    const k = keyOf(r.family, r.subjectId, r.seasonId, r.feeClass, r.kind);
    const have = open.get(k);
    if (!have || r.effectiveFrom > have.effectiveFrom) open.set(k, r);
  }
  const standard = snap.seasons.find((s) => s.code === "STANDARD") ?? null;
  const seen = new Map<string, OtherRate>();

  for (const r of sheet.rates) {
    const at = (message: string) => err(r.tab, r.row, r.column ? `${r.column}: ${message}` : message);
    const before = errors.length;
    let subjectId: number | null = null;
    let subjectName = r.subject ?? "";
    let currency: "USD" | "LKR" | "PERCENT" = CURRENCY[r.family] ?? "USD";
    const found = (what: string, items: readonly { id: number; name: string }[]) => find(items, r.subject ?? "", what, r.tab, r.row);
    switch (r.subjectKind) {
      case "attraction": {
        const hit = find(snap.attractions, r.subject ?? "", "Attraction", r.tab, r.row, (a) => !r.destination || normalName(a.destination) === normalName(r.destination), " Give the Destination too.");
        if (hit) {
          subjectId = hit.id;
          subjectName = hit.name;
        }
        break;
      }
      case "vehicle_type": {
        const hit = found("Vehicle type", snap.vehicleTypes);
        if (hit) subjectId = hit.id;
        break;
      }
      case "destination":
        if (r.subject) {
          const hit = found("Destination", snap.destinations);
          if (hit) subjectId = hit.id;
        } else subjectName = "All destinations";
        break;
      case "misc_cost_type": {
        const hit = found("Cost", snap.miscTypes);
        if (hit) subjectId = hit.id;
        break;
      }
      case "package": {
        const hit = found("Package", snap.packages);
        if (hit) subjectId = hit.id;
        break;
      }
      case "promotion": {
        const hit = found("Promotion", snap.promotions);
        if (hit) {
          subjectId = hit.id;
          const type = snap.promotions.find((p) => p.id === hit.id)!.type;
          if (type === "COMPLIMENTARY") err(r.tab, r.row, `Promotion "${hit.name}" is a complimentary offer and has no value to set.`);
          else currency = type === "PERCENTAGE" ? "PERCENT" : "USD";
        }
        break;
      }
      case "none":
        subjectName = "";
        break;
    }

    // the season: vehicles and guide accommodation are seasonal, and a blank season is the all-year Standard rate
    let seasonId: number | null = null;
    let seasonName = "";
    if (r.family === "VEHICLE_PER_KM" || r.family === "GUIDE_ACCOMMODATION") {
      if (r.season) {
        const key = normalName(r.season);
        const s = snap.seasons.find((x) => normalName(x.name) === key || normalName(x.code) === key);
        if (s) {
          seasonId = s.id;
          seasonName = s.name;
        } else err(r.tab, r.row, `Season "${r.season}" is not in the system (${snap.seasons.map((x) => x.name).join(", ")}).`);
      } else if (standard) {
        seasonId = standard.id;
        seasonName = standard.name;
      } else err(r.tab, r.row, "There is no Standard season to use for an all-year rate.");
    }
    if (errors.length > before) continue; // a grid row says this once per cell: the end of the function keeps one

    const duplicate = keyOf(r.family, subjectId, seasonId, r.feeClass, r.kind);
    const first = seen.get(duplicate);
    if (first) {
      at(`listed twice (first on ${first.tab} row ${first.row}).`);
      continue;
    }
    seen.set(duplicate, r);

    const label = [subjectName, seasonName && seasonName !== "Standard" ? seasonName : "", r.feeClass && r.kind !== "GUEST_ENTRY_FEE" ? r.feeClass.toLowerCase() : "", r.what].filter(Boolean).join(" · ");
    const current = open.get(duplicate) ?? null;
    if (current && current.cents === r.cents && current.currency === currency) continue; // nothing changed
    const from = r.from ?? today;
    let sameDay = false;
    if (current) {
      if (from < current.effectiveFrom) {
        at(`the rate now in force began on ${current.effectiveFrom}, after the From date ${from}. Use a later date.`);
        continue;
      }
      sameDay = from === current.effectiveFrom;
    }
    ops.push({ t: "orate.set", family: r.family, subjectId, seasonId, feeClass: r.feeClass, kind: r.kind, cents: r.cents, currency, from, openId: current?.id ?? null, sameDay });
    note("other_rate", current ? "changed" : "new", GROUP[r.family], label, current ? money(current.cents, current.currency) : undefined, money(r.cents, currency));
  }

  // ---------------------------------------------------------------- special requests
  const specialSeen = new Map<string, number>();
  const hotelHits = (name: string) => snap.hotels.filter((h) => normalName(h.name) === normalName(name) || (h.code ? normalName(h.code) === normalName(name) : false));
  for (const s of sheet.special) {
    const tab = "Special requests";
    const eventName = SPECIAL_EVENT_NAME[s.event];
    if (!eventVenues(s.event).includes(s.venueType)) {
      err(tab, s.row, `${eventName} is held at a hotel; only the Gala Dinner can be at a restaurant.`);
      continue;
    }
    let propertyId: number | null = null;
    let restaurantId: number | null = null;
    let venueName = s.venue;
    if (s.venueType === "HOTEL") {
      const hits = hotelHits(s.venue);
      if (hits.length !== 1) {
        err(tab, s.row, hits.length > 1 ? `Hotel "${s.venue}" matches more than one property; use the hotel code.` : `Hotel "${s.venue}" is not in the system. Check the spelling, or add the hotel first.`);
        continue;
      }
      const h = hits[0]!;
      if (!h.offersSpecial) {
        err(tab, s.row, `${h.name} is not marked as offering conferences and gala dinners. Tick it on the hotel in the system first.`);
        continue;
      }
      propertyId = h.id;
      venueName = h.name;
    } else {
      const hit = find(snap.restaurants, s.venue, "Restaurant", tab, s.row);
      if (!hit) continue;
      restaurantId = hit.id;
      venueName = hit.name;
    }
    let itemId: number | null = null;
    if (s.item !== null) {
      const hit = snap.specialItems.find((i) => i.kind === "ADDON" && i.events.includes(s.event) && normalName(i.name) === normalName(s.item!));
      if (!hit) {
        const names = snap.specialItems.filter((i) => i.kind === "ADDON" && i.events.includes(s.event)).map((i) => i.name);
        err(tab, s.row, `"${s.item}" is not an add-on of ${eventName}. Use Package, or one of: ${names.join(", ") || "none set up"}.`);
        continue;
      }
      itemId = hit.id;
    }
    const k = `${s.event}|${itemId ?? ""}|${propertyId ?? ""}|${restaurantId ?? ""}`;
    if (specialSeen.has(k)) {
      err(tab, s.row, `listed twice (first on row ${specialSeen.get(k)}).`);
      continue;
    }
    specialSeen.set(k, s.row);
    const current = snap.specialRates.find((x) => x.event === s.event && x.itemId === itemId && x.propertyId === propertyId && x.restaurantId === restaurantId) ?? null;
    const per = s.per ?? (current ? (current.per as "PERSON" | "EVENT") : itemId === null ? "PERSON" : null);
    if (per === null) {
      err(tab, s.row, "Say how the add-on is charged: Per person or Once for the event.");
      continue;
    }
    if (current && current.cents === s.cents && current.per === per) continue;
    ops.push({ t: "special.set", id: current?.id ?? null, data: { event: s.event, itemId, propertyId, restaurantId, per, cents: s.cents } });
    const what = `${eventName} · ${itemId === null ? "package" : s.item}`;
    note("special_rate", current ? "changed" : "new", venueName, what, current ? `${usd(current.cents)} ${current.per === "PERSON" ? "per person" : "once"}` : undefined, `${usd(s.cents)} ${per === "PERSON" ? "per person" : "once"}`);
  }

  // ---------------------------------------------------------------- arrival charges
  const arrivalSeen = new Set<number>();
  for (const a of sheet.arrival) {
    const hit = find(snap.arrival, a.name, "Arrival charge", "Arrival charges", a.row);
    if (!hit) continue;
    if (arrivalSeen.has(hit.id)) {
      err("Arrival charges", a.row, `"${hit.name}" is listed twice.`);
      continue;
    }
    arrivalSeen.add(hit.id);
    if (hit.cents === a.cents) continue;
    ops.push({ t: "arrival.set", id: hit.id, cents: a.cents });
    note("arrival_charge", hit.cents === null ? "new" : "changed", "Arrival charges", hit.name, hit.cents === null ? undefined : usd(hit.cents), usd(a.cents));
  }

  // ---------------------------------------------------------------- guide costs
  const guideSeen = new Set<number>();
  for (const g of sheet.guideCosts) {
    const hit = snap.guideCosts.find((c) => c.guideType === g.guideType && c.person === g.person && c.kind === g.kind);
    if (!hit) {
      err("Guide costs", g.row, `There is no ${g.kind === "FEE" ? "daily fee" : "accommodation charge"} of the ${g.person.toLowerCase()} for the ${g.guideType.toLowerCase()} choice. The lines are listed under Master data > Guide costs.`);
      continue;
    }
    if (guideSeen.has(hit.id)) {
      err("Guide costs", g.row, "listed twice.");
      continue;
    }
    guideSeen.add(hit.id);
    if (hit.cents === g.cents) continue;
    ops.push({ t: "guidecost.set", id: hit.id, cents: g.cents });
    note("guide_cost", "changed", "Guide costs", `${g.guideType.toLowerCase()} choice · ${g.person.toLowerCase()} ${g.kind === "FEE" ? "daily fee" : "accommodation"}`, lkr(hit.cents), lkr(g.cents));
  }

  // ---------------------------------------------------------------- expressway tolls
  const tripSeen = new Set<number>();
  for (const t of sheet.tolls) {
    const trip = snap.trips.find((x) => normalName(x.entrance) === normalName(t.entrance) && normalName(x.exit) === normalName(t.exit));
    if (!trip) {
      err("Expressway tolls", t.row, `The journey ${t.entrance} to ${t.exit} is not held. Add it under Master data > Expressways first.`);
      continue;
    }
    if (tripSeen.has(trip.id)) {
      err("Expressway tolls", t.row, "this journey is listed twice.");
      continue;
    }
    tripSeen.add(trip.id);
    const changed = t.fees.filter((f) => trip.fees.find((x) => x.category === f.category)?.cents !== f.cents);
    if (changed.length === 0) continue;
    ops.push({ t: "toll.set", tripId: trip.id, fees: changed.map((f) => ({ category: f.category, cents: f.cents })) });
    for (const f of changed) {
      const was = trip.fees.find((x) => x.category === f.category)?.cents;
      note("expressway_toll", was === undefined ? "new" : "changed", `${trip.entrance} to ${trip.exit}`, `Category ${f.category}`, was === undefined ? undefined : lkr(was), lkr(f.cents));
    }
  }

  const unique = errors.filter((e, i) => errors.findIndex((o) => o.tab === e.tab && o.row === e.row && o.message === e.message) === i);
  const counts: Record<string, number> = {};
  for (const d of diff) counts[`${d.kind}.${d.action}`] = (counts[`${d.kind}.${d.action}`] ?? 0) + 1;
  return { ops, diff, errors: unique, counts };
}
