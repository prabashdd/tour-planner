/**
 * Compare the parsed sheet with what the database holds and decide what to do (no I/O, fully testable):
 *
 * - rows with errors are reported by sheet row and skipped; everything else proceeds;
 * - new rows are created, changed rows applied (a changed rate closes the old row and opens a new one);
 * - rows that disappeared from the sheet are only FLAGGED, never ended, and are un-flagged if they come back;
 * - currency and the tax / service-charge flags are stored on the hotel (ADR 0021).
 */
import { normalName } from "../keys";
import type { ParsedSheet, SyncError } from "./parse";
import { TAB } from "./parse";

// ---- what the database holds (loaded by run.ts)
export type Snapshot = {
  properties: { id: number; name: string; code: string | null; currency: "USD" | "LKR"; taxIncluded: boolean | null; serviceChargeIncluded: boolean | null; terms: string | null; confirmed: boolean; source: string }[];
  rooms: { id: number; propertyId: number; name: string; category: string | null; pricingUnit: "ROOM" | "UNIT"; units: number | null; maxTotal: number | null; maxAdults: number | null; maxChildren: number | null; maxExtraBeds: number | null; notes: string | null }[];
  periods: { id: number; propertyId: number; market: string | null; label: string; validFrom: string; validTo: string }[];
  rates: { id: number; periodId: number; roomId: number; mealPlan: string | null; occupancy: string; cents: number; note: string | null; missing: boolean }[];
  supplements: { id: number; propertyId: number; kind: string; label: string | null; cents: number; unit: string; compulsory: boolean; appliesOn: string | null; note: string | null }[];
  childPolicy: { id: number; propertyId: number; appliesTo: string; ageFrom: number; ageTo: number; bed: string | null; mealPlan: string | null; charge: string; percent: number | null; cents: number | null; note: string | null }[];
  cancellations: { id: number; propertyId: number; period: string | null; withinDays: number; penaltyPercent: number; basis: string; note: string | null }[];
  stayRules: { id: number; propertyId: number; from: string; to: string; minNights: number; note: string | null }[];
};

// ---- what to do
/** What the Hotels tab says about a hotel's rates. `confirmed` false (status DRAFT) keeps the hotel from being quoted. */
export type HotelTerms = { currency: "USD" | "LKR"; taxIncluded: boolean | null; serviceChargeIncluded: boolean | null; terms: string | null; confirmed: boolean };
export type RoomData = { propertyId: number; name: string; category: string | null; pricingUnit: "ROOM" | "UNIT"; units: number | null; maxTotal: number | null; maxAdults: number | null; maxChildren: number | null; maxExtraBeds: number | null; notes: string | null };

export type Op =
  | { t: "hotel.update"; id: number; data: HotelTerms }
  | { t: "period.create"; propertyId: number; label: string; market: string | null; from: string; to: string }
  | { t: "period.update"; id: number; market: string | null; from: string; to: string }
  | { t: "room.create"; data: RoomData }
  | { t: "room.update"; id: number; data: RoomData }
  | { t: "rate.create"; propertyId: number; period: string; roomRef: RoomRef; mealPlan: string | null; occupancy: string; cents: number; note: string | null; supersedeId: number | null }
  | { t: "rate.flag"; id: number }
  | { t: "rate.unflag"; id: number }
  | { t: "supplement.create"; propertyId: number; row: SupplementData }
  | { t: "supplement.update"; id: number; row: SupplementData }
  | { t: "child.create"; propertyId: number; row: ChildData }
  | { t: "child.update"; id: number; row: ChildData }
  | { t: "cancellation.create"; propertyId: number; row: CancellationData }
  | { t: "cancellation.update"; id: number; row: CancellationData }
  | { t: "stay.create"; propertyId: number; row: StayData }
  | { t: "stay.update"; id: number; row: StayData };

export type RoomRef = { id: number } | { propertyId: number; name: string };
export type SupplementData = { kind: string; label: string | null; cents: number; unit: string; compulsory: boolean; appliesOn: string | null; note: string | null };
export type ChildData = { appliesTo: string; ageFrom: number; ageTo: number; bed: string | null; mealPlan: string | null; charge: string; percent: number | null; cents: number | null; note: string | null };
export type CancellationData = { period: string | null; withinDays: number; penaltyPercent: number; basis: string; note: string | null };
export type StayData = { from: string; to: string; minNights: number; note: string | null };

/** "hotel" is the Hotels tab; older stored runs may carry "contract" for the same thing. */
export type DiffKind = "hotel" | "period" | "room" | "rate" | "supplement" | "child_policy" | "cancellation" | "stay_rule" | "other_rate" | "special_rate" | "arrival_charge" | "guide_cost" | "expressway_toll";
export type DiffEntry = {
  kind: DiffKind;
  action: "new" | "changed" | "flagged" | "restored";
  hotel: string;
  label: string;
  before?: string;
  after?: string;
};

export type Plan = {
  ops: Op[];
  diff: DiffEntry[];
  errors: SyncError[];
  counts: Record<string, number>;
};

const money = (cents: number, currency: string) => `${currency} ${(cents / 100).toFixed(2)}`;
const same = <T>(a: T, b: T) => a === b;

export function buildPlan(sheet: ParsedSheet, snap: Snapshot): Plan {
  const errors: SyncError[] = [...sheet.errors];
  const ops: Op[] = [];
  const diff: DiffEntry[] = [];
  const err = (tab: string, row: number, message: string) => errors.push({ tab, row, message });

  // ---- hotels
  const byName = new Map<string, typeof snap.properties>();
  for (const p of snap.properties) {
    for (const k of new Set([normalName(p.name), p.code ? normalName(p.code) : ""])) {
      if (!k) continue;
      byName.set(k, [...(byName.get(k) ?? []), p]);
    }
  }
  const hotelCache = new Map<string, (typeof snap.properties)[number] | null>();
  const hotelOf = (tab: string, row: number, name: string) => {
    const k = normalName(name);
    if (!hotelCache.has(k)) {
      const hits = byName.get(k) ?? [];
      hotelCache.set(k, hits.length === 1 ? hits[0]! : null);
      if (hits.length > 1) hotelCache.set(`${k}!ambiguous`, null);
    }
    const hit = hotelCache.get(k) ?? null;
    if (!hit) {
      const many = (byName.get(k) ?? []).length > 1;
      err(tab, row, many ? `Hotel "${name}" matches more than one property; use the hotel code.` : `Hotel "${name}" is not in the system. Check the spelling, or add the hotel first.`);
    }
    return hit;
  };

  // ---- the Hotels tab: each hotel's currency, tax flags and whether its rates are confirmed
  type SheetHotel = { row: number; prop: (typeof snap.properties)[number]; data: HotelTerms };
  const hotels = new Map<number, SheetHotel>();
  for (const h of sheet.hotels) {
    const prop = hotelOf(TAB.hotels, h.row, h.hotel);
    if (!prop) continue;
    if (hotels.has(prop.id)) {
      err(TAB.hotels, h.row, `${prop.name} is listed twice (first on row ${hotels.get(prop.id)!.row}).`);
      continue;
    }
    hotels.set(prop.id, { row: h.row, prop, data: { currency: h.currency, taxIncluded: h.taxIncluded, serviceChargeIncluded: h.serviceChargeIncluded, terms: h.terms, confirmed: h.status === "ACTIVE" } });
  }
  const hotelFor = (tab: string, row: number, hotel: string) => {
    const prop = hotelOf(tab, row, hotel);
    if (!prop) return null;
    const found = hotels.get(prop.id);
    if (!found) {
      err(tab, row, `${prop.name} is not on the Hotels tab (or its row there has an error).`);
      return null;
    }
    return found;
  };

  // ---- periods
  type SheetPeriod = { row: number; from: string; to: string; label: string; market: string | null };
  const periods = new Map<string, SheetPeriod>(); // hotel id # period
  const periodsOf = new Map<number, SheetPeriod[]>();
  for (const p of sheet.periods) {
    const h = hotelFor(TAB.periods, p.row, p.hotel);
    if (!h) continue;
    if (p.from > p.to) {
      err(TAB.periods, p.row, "From is after To.");
      continue;
    }
    const pk = `${h.prop.id}#${normalName(p.label)}`;
    if (periods.has(pk)) {
      err(TAB.periods, p.row, `Period "${p.label}" is listed twice for this hotel.`);
      continue;
    }
    // periods of one market must not overlap (periods of different markets may)
    const overlap = (periodsOf.get(h.prop.id) ?? []).find((o) => o.market === p.market && p.from <= o.to && p.to >= o.from);
    if (overlap) {
      err(TAB.periods, p.row, `Period "${p.label}" overlaps "${overlap.label}" (row ${overlap.row}).`);
      continue;
    }
    const entry = { row: p.row, from: p.from, to: p.to, label: p.label, market: p.market };
    periods.set(pk, entry);
    periodsOf.set(h.prop.id, [...(periodsOf.get(h.prop.id) ?? []), entry]);
  }

  // ---- rooms (sheet rooms, plus rooms already in the database)
  const roomMap = new Map<string, { data: RoomData; id: number | null; row: number | null }>();
  for (const r of snap.rooms) {
    roomMap.set(`${r.propertyId}#${normalName(r.name)}`, { id: r.id, row: null, data: { propertyId: r.propertyId, name: r.name, category: r.category, pricingUnit: r.pricingUnit, units: r.units, maxTotal: r.maxTotal, maxAdults: r.maxAdults, maxChildren: r.maxChildren, maxExtraBeds: r.maxExtraBeds, notes: r.notes } });
  }
  const sheetRoomKeys = new Set<string>();
  for (const r of sheet.rooms) {
    const prop = hotelOf(TAB.rooms, r.row, r.hotel);
    if (!prop) continue;
    const k = `${prop.id}#${normalName(r.room)}`;
    if (sheetRoomKeys.has(k)) {
      err(TAB.rooms, r.row, `Room "${r.room}" is listed twice for ${prop.name}.`);
      continue;
    }
    sheetRoomKeys.add(k);
    const existing = roomMap.get(k);
    const e = existing?.data;
    // A blank sheet cell means "no opinion": it never erases a value Head Office set by hand or an earlier sync loaded.
    const data: RoomData = {
      propertyId: prop.id,
      name: r.room,
      category: r.category ?? e?.category ?? null,
      pricingUnit: r.pricingUnit ?? e?.pricingUnit ?? "ROOM",
      units: r.units ?? e?.units ?? null,
      maxTotal: r.maxTotal ?? e?.maxTotal ?? null,
      maxAdults: r.maxAdults ?? e?.maxAdults ?? null,
      maxChildren: r.maxChildren ?? e?.maxChildren ?? null,
      maxExtraBeds: r.maxExtraBeds ?? e?.maxExtraBeds ?? null,
      notes: r.notes ?? e?.notes ?? null,
    };
    if (!existing || !e) {
      ops.push({ t: "room.create", data });
      diff.push({ kind: "room", action: "new", hotel: prop.name, label: r.room });
      roomMap.set(k, { id: null, row: r.row, data });
    } else {
      const changed = !(same(e.category, data.category) && same(e.pricingUnit, data.pricingUnit) && same(e.units, data.units) && same(e.maxTotal, data.maxTotal) && same(e.maxAdults, data.maxAdults) && same(e.maxChildren, data.maxChildren) && same(e.maxExtraBeds, data.maxExtraBeds) && same(e.notes, data.notes));
      if (changed && existing.id !== null) {
        ops.push({ t: "room.update", id: existing.id, data });
        diff.push({ kind: "room", action: "changed", hotel: prop.name, label: r.room });
      }
      roomMap.set(k, { id: existing.id, row: r.row, data });
    }
  }

  // ---- rates
  const attempted = new Set<string>();
  const sheetRateKeys = new Set<string>();
  const rateKey = (pk: string, rk: string, meal: string | null, occ: string) => `${pk}#${rk}#${meal ?? ""}#${occ}`;

  // A rate whose row had a bad cell still counts as present
  for (const b of sheet.brokenRates) {
    const hits = byName.get(normalName(b.hotel)) ?? [];
    if (hits.length !== 1) continue;
    attempted.add(rateKey(`${hits[0]!.id}#${normalName(b.period)}`, `${hits[0]!.id}#${normalName(b.room)}`, b.mealPlan, b.occupancy));
  }

  // existing open rates by the same key
  const propById = new Map(snap.properties.map((p) => [p.id, p]));
  const periodById = new Map(snap.periods.map((p) => [p.id, p]));
  const roomById = new Map(snap.rooms.map((r) => [r.id, r]));
  const existingRates = new Map<string, (typeof snap.rates)[number]>();
  for (const r of snap.rates) {
    const period = periodById.get(r.periodId);
    const room = roomById.get(r.roomId);
    if (!period || !room) continue;
    existingRates.set(rateKey(`${period.propertyId}#${normalName(period.label)}`, `${room.propertyId}#${normalName(room.name)}`, r.mealPlan, r.occupancy), r);
  }

  for (const r of sheet.rates) {
    const h = hotelFor(TAB.rates, r.row, r.hotel);
    if (!h) continue;
    const pk = `${h.prop.id}#${normalName(r.period)}`;
    const rk = `${h.prop.id}#${normalName(r.room)}`;
    const key = rateKey(pk, rk, r.mealPlan, r.occupancy);
    attempted.add(key);
    const period = periods.get(pk);
    if (!period) {
      err(TAB.rates, r.row, `Period "${r.period}" is not on the Periods tab for this hotel (or its row there has an error).`);
      continue;
    }
    const room = roomMap.get(rk);
    if (!room) {
      err(TAB.rates, r.row, `Room "${r.room}" is not on the Rooms tab for ${h.prop.name}.`);
      continue;
    }
    if (room.data.pricingUnit === "UNIT") {
      if (r.occupancy !== "UNIT" || r.mealPlan) {
        err(TAB.rates, r.row, `${r.room} is priced per unit: use occupancy UNIT and leave the meal plan empty.`);
        continue;
      }
    } else if (r.occupancy === "UNIT" || !r.mealPlan) {
      err(TAB.rates, r.row, `${r.room} is priced per room: give a meal plan and occupancy SGL, DBL or TPL.`);
      continue;
    }
    if (sheetRateKeys.has(key)) {
      err(TAB.rates, r.row, "This rate (period, room, meal plan, occupancy) is listed twice.");
      continue;
    }
    sheetRateKeys.add(key);
    const roomRef: RoomRef = room.id !== null ? { id: room.id } : { propertyId: h.prop.id, name: room.data.name };
    const label = `${period.label} · ${r.room} · ${r.mealPlan ?? "unit"} ${r.occupancy}`;
    const existing = existingRates.get(key);
    const entryBase = { kind: "rate" as const, hotel: h.prop.name, label };
    if (!existing) {
      ops.push({ t: "rate.create", propertyId: h.prop.id, period: period.label, roomRef, mealPlan: r.mealPlan, occupancy: r.occupancy, cents: r.cents, note: r.note, supersedeId: null });
      diff.push({ ...entryBase, action: "new", after: money(r.cents, h.data.currency) });
    } else if (existing.cents !== r.cents) {
      ops.push({ t: "rate.create", propertyId: h.prop.id, period: period.label, roomRef, mealPlan: r.mealPlan, occupancy: r.occupancy, cents: r.cents, note: r.note, supersedeId: existing.id });
      diff.push({ ...entryBase, action: "changed", before: money(existing.cents, h.data.currency), after: money(r.cents, h.data.currency) });
    } else if (existing.missing) {
      ops.push({ t: "rate.unflag", id: existing.id });
      diff.push({ ...entryBase, action: "restored", after: money(r.cents, h.data.currency) });
    }
  }

  // ---- hotel terms, and period create / update
  for (const h of hotels.values()) {
    const have = h.prop;
    const d = h.data;
    const changed: string[] = [];
    if (have.currency !== d.currency) changed.push("currency");
    if (have.taxIncluded !== d.taxIncluded) changed.push("tax flag");
    if (have.serviceChargeIncluded !== d.serviceChargeIncluded) changed.push("service charge flag");
    if (have.terms !== d.terms) changed.push("terms");
    if (have.confirmed !== d.confirmed) changed.push(d.confirmed ? "rates confirmed" : "rates not confirmed");
    if (changed.length) {
      ops.push({ t: "hotel.update", id: have.id, data: d });
      diff.push({ kind: "hotel", action: "changed", hotel: have.name, label: "Rate terms", after: changed.join(", ") });
    }
    const existingPeriods = snap.periods.filter((p) => p.propertyId === have.id);
    for (const p of periodsOf.get(have.id) ?? []) {
      const found = existingPeriods.find((e) => normalName(e.label) === normalName(p.label));
      const market = p.market === null ? "" : ` (${p.market})`;
      if (!found) {
        ops.push({ t: "period.create", propertyId: have.id, label: p.label, market: p.market, from: p.from, to: p.to });
        diff.push({ kind: "period", action: "new", hotel: have.name, label: p.label, after: `${p.from} to ${p.to}${market}` });
      } else if (found.validFrom !== p.from || found.validTo !== p.to || found.market !== p.market) {
        ops.push({ t: "period.update", id: found.id, market: p.market, from: p.from, to: p.to });
        diff.push({ kind: "period", action: "changed", hotel: have.name, label: p.label, before: `${found.validFrom} to ${found.validTo}${found.market ? ` (${found.market})` : ""}`, after: `${p.from} to ${p.to}${market}` });
      }
    }
  }
  // Never flag anything from a sheet that listed no valid hotel at all (an empty or broken fetch must not flag everything)
  if (hotels.size > 0) {
    for (const [key, ex] of existingRates) {
      const period = periodById.get(ex.periodId)!;
      if (!hotels.has(period.propertyId) || attempted.has(key) || ex.missing) continue;
      const room = roomById.get(ex.roomId)!;
      const prop = propById.get(period.propertyId);
      ops.push({ t: "rate.flag", id: ex.id });
      diff.push({ kind: "rate", action: "flagged", hotel: prop?.name ?? "", label: `${period.label} · ${room.name} · ${ex.mealPlan ?? "unit"} ${ex.occupancy}`, before: money(ex.cents, prop?.currency ?? "USD") });
    }
  }

  // ---- supplements, child policy, cancellation and stay rules (only when their tab is present)
  const present = new Set(sheet.tabsPresent);
  const existingBy = <T extends { propertyId: number }>(rows: T[]) => {
    const m = new Map<number, T[]>();
    for (const r of rows) m.set(r.propertyId, [...(m.get(r.propertyId) ?? []), r]);
    return m;
  };
  type Keyed<D> = { tab: string; row: number; h: SheetHotel; key: string; data: D };
  const diffSet = <D, E extends { id: number; propertyId: number }>(
    kind: DiffKind,
    sheetRows: Keyed<D>[],
    existing: E[],
    keyOfExisting: (e: E) => string,
    equal: (e: E, d: D) => boolean,
    create: (propertyId: number, d: D) => Op,
    update: (id: number, d: D) => Op,
    describe: (d: D) => string,
  ) => {
    const seen = new Set<string>();
    const byHotel = existingBy(existing);
    for (const s of sheetRows) {
      const full = `${s.h.prop.id}#${s.key}`;
      if (seen.has(full)) {
        err(s.tab, s.row, "This line is listed twice for the hotel.");
        continue;
      }
      seen.add(full);
      const have = (byHotel.get(s.h.prop.id) ?? []).find((e) => keyOfExisting(e) === s.key);
      const entry = { kind, hotel: s.h.prop.name, label: describe(s.data) };
      if (!have) {
        ops.push(create(s.h.prop.id, s.data));
        diff.push({ ...entry, action: "new" });
      } else if (!equal(have, s.data)) {
        ops.push(update(have.id, s.data));
        diff.push({ ...entry, action: "changed" });
      }
    }
    // Lines that disappeared are reported (flagged) but not deleted
    for (const sh of hotels.values()) {
      for (const e of byHotel.get(sh.prop.id) ?? []) {
        if (!seen.has(`${sh.prop.id}#${keyOfExisting(e)}`)) {
          diff.push({ kind, action: "flagged", hotel: sh.prop.name, label: keyOfExisting(e) });
        }
      }
    }
  };

  if (present.has(TAB.supplements)) {
    const rows: Keyed<SupplementData>[] = [];
    for (const s of sheet.supplements) {
      const h = hotelFor(TAB.supplements, s.row, s.hotel);
      if (h) rows.push({ tab: TAB.supplements, row: s.row, h, key: `${s.kind}|${normalName(s.label ?? "")}|${s.appliesOn ?? ""}`, data: { kind: s.kind, label: s.label, cents: s.cents, unit: s.unit, compulsory: s.compulsory, appliesOn: s.appliesOn, note: s.note } });
    }
    diffSet("supplement", rows, snap.supplements, (e) => `${e.kind}|${normalName(e.label ?? "")}|${e.appliesOn ?? ""}`,
      (e, d) => e.cents === d.cents && e.unit === d.unit && e.compulsory === d.compulsory && e.note === d.note,
      (propertyId, row) => ({ t: "supplement.create", propertyId, row }), (id, row) => ({ t: "supplement.update", id, row }), (d) => `${d.kind}${d.label ? ` (${d.label})` : ""}`);
  }
  if (present.has(TAB.childPolicy)) {
    const rows: Keyed<ChildData>[] = [];
    for (const s of sheet.childPolicy) {
      const h = hotelFor(TAB.childPolicy, s.row, s.hotel);
      if (h) rows.push({ tab: TAB.childPolicy, row: s.row, h, key: `${s.appliesTo}|${s.ageFrom}|${s.ageTo}|${s.bed ?? ""}|${s.mealPlan ?? ""}`, data: { appliesTo: s.appliesTo, ageFrom: s.ageFrom, ageTo: s.ageTo, bed: s.bed, mealPlan: s.mealPlan, charge: s.charge, percent: s.percent, cents: s.cents, note: s.note } });
    }
    diffSet("child_policy", rows, snap.childPolicy, (e) => `${e.appliesTo}|${e.ageFrom}|${e.ageTo}|${e.bed ?? ""}|${e.mealPlan ?? ""}`,
      (e, d) => e.charge === d.charge && e.percent === d.percent && e.cents === d.cents && e.note === d.note,
      (propertyId, row) => ({ t: "child.create", propertyId, row }), (id, row) => ({ t: "child.update", id, row }), (d) => `${d.appliesTo} ages ${d.ageFrom}-${d.ageTo}${d.bed ? ` ${d.bed}` : ""}`);
  }
  if (present.has(TAB.rules)) {
    const cancels: Keyed<CancellationData>[] = [];
    for (const s of sheet.cancellations) {
      const h = hotelFor(TAB.rules, s.row, s.hotel);
      if (h) cancels.push({ tab: TAB.rules, row: s.row, h, key: `${normalName(s.period ?? "")}|${s.withinDays}`, data: { period: s.period, withinDays: s.withinDays, penaltyPercent: s.penaltyPercent, basis: s.basis, note: s.note } });
    }
    diffSet("cancellation", cancels, snap.cancellations, (e) => `${normalName(e.period ?? "")}|${e.withinDays}`,
      (e, d) => e.penaltyPercent === d.penaltyPercent && e.basis === d.basis && e.note === d.note,
      (propertyId, row) => ({ t: "cancellation.create", propertyId, row }), (id, row) => ({ t: "cancellation.update", id, row }), (d) => `${d.withinDays} days${d.period ? `, ${d.period}` : ""}`);
    const stays: Keyed<StayData>[] = [];
    for (const s of sheet.stayRules) {
      const h = hotelFor(TAB.rules, s.row, s.hotel);
      if (h) stays.push({ tab: TAB.rules, row: s.row, h, key: `${s.from}|${s.to}`, data: { from: s.from, to: s.to, minNights: s.minNights, note: s.note } });
    }
    diffSet("stay_rule", stays, snap.stayRules, (e) => `${e.from}|${e.to}`,
      (e, d) => e.minNights === d.minNights && e.note === d.note,
      (propertyId, row) => ({ t: "stay.create", propertyId, row }), (id, row) => ({ t: "stay.update", id, row }), (d) => `${d.from} to ${d.to}: minimum ${d.minNights} nights`);
  }

  const counts: Record<string, number> = { errors: errors.length };
  for (const d of diff) counts[`${d.kind}.${d.action}`] = (counts[`${d.kind}.${d.action}`] ?? 0) + 1;
  return { ops, diff, errors, counts };
}
