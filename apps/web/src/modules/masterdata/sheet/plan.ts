/**
 * Compare the parsed sheet with what the database holds and decide what to do (no I/O, fully testable):
 *
 * - rows with errors are reported by sheet row and skipped; everything else proceeds;
 * - new rows are created, changed rows applied (a changed rate closes the old row and opens a new one);
 * - rows that disappeared from the sheet are only FLAGGED, never ended, and are un-flagged if they come back;
 * - tax / service-charge flags are stored per contract.
 */
import { contractKey, normalName } from "../keys";
import type { ParsedSheet, SyncError } from "./parse";
import { TAB } from "./parse";

// ---- what the database holds (loaded by run.ts)
export type Snapshot = {
  properties: { id: number; name: string; code: string | null }[];
  rooms: { id: number; propertyId: number; name: string; category: string | null; pricingUnit: "ROOM" | "UNIT"; units: number | null; maxTotal: number | null; maxAdults: number | null; maxChildren: number | null; maxExtraBeds: number | null; notes: string | null }[];
  contracts: { id: number; propertyId: number; key: string; name: string; market: string | null; validFrom: string | null; validTo: string | null; bookingFrom: string | null; bookingTo: string | null; currency: "USD" | "LKR"; taxIncluded: boolean | null; serviceChargeIncluded: boolean | null; terms: string | null; status: string; source: string; missing: boolean }[];
  periods: { id: number; contractId: number; label: string; validFrom: string; validTo: string }[];
  rates: { id: number; periodId: number; roomId: number; mealPlan: string | null; occupancy: string; cents: number; note: string | null; missing: boolean }[];
  supplements: { id: number; contractId: number; kind: string; label: string | null; cents: number; unit: string; compulsory: boolean; appliesOn: string | null; note: string | null }[];
  childPolicy: { id: number; contractId: number; appliesTo: string; ageFrom: number; ageTo: number; bed: string | null; mealPlan: string | null; charge: string; percent: number | null; cents: number | null; note: string | null }[];
  cancellations: { id: number; contractId: number; period: string | null; withinDays: number; penaltyPercent: number; basis: string; note: string | null }[];
  stayRules: { id: number; contractId: number; from: string; to: string; minNights: number; note: string | null }[];
};

// ---- what to do
export type ContractData = {
  propertyId: number; name: string; market: string | null; validFrom: string | null; validTo: string | null; bookingFrom: string | null;
  bookingTo: string | null; currency: "USD" | "LKR"; taxIncluded: boolean | null; serviceChargeIncluded: boolean | null; terms: string | null; status: "ACTIVE" | "DRAFT" | "ENDED";
};
export type RoomData = { propertyId: number; name: string; category: string | null; pricingUnit: "ROOM" | "UNIT"; units: number | null; maxTotal: number | null; maxAdults: number | null; maxChildren: number | null; maxExtraBeds: number | null; notes: string | null };

export type Op =
  | { t: "contract.create"; ckey: string; data: ContractData }
  | { t: "contract.update"; id: number; data: ContractData }
  | { t: "contract.flag"; id: number }
  | { t: "contract.unflag"; id: number }
  | { t: "period.create"; ckey: string; label: string; from: string; to: string }
  | { t: "period.update"; id: number; from: string; to: string }
  | { t: "room.create"; data: RoomData }
  | { t: "room.update"; id: number; data: RoomData }
  | { t: "rate.create"; ckey: string; period: string; roomRef: RoomRef; mealPlan: string | null; occupancy: string; cents: number; note: string | null; supersedeId: number | null }
  | { t: "rate.flag"; id: number }
  | { t: "rate.unflag"; id: number }
  | { t: "supplement.create"; ckey: string; row: SupplementData }
  | { t: "supplement.update"; id: number; row: SupplementData }
  | { t: "child.create"; ckey: string; row: ChildData }
  | { t: "child.update"; id: number; row: ChildData }
  | { t: "cancellation.create"; ckey: string; row: CancellationData }
  | { t: "cancellation.update"; id: number; row: CancellationData }
  | { t: "stay.create"; ckey: string; row: StayData }
  | { t: "stay.update"; id: number; row: StayData };

export type RoomRef = { id: number } | { propertyId: number; name: string };
export type SupplementData = { kind: string; label: string | null; cents: number; unit: string; compulsory: boolean; appliesOn: string | null; note: string | null };
export type ChildData = { appliesTo: string; ageFrom: number; ageTo: number; bed: string | null; mealPlan: string | null; charge: string; percent: number | null; cents: number | null; note: string | null };
export type CancellationData = { period: string | null; withinDays: number; penaltyPercent: number; basis: string; note: string | null };
export type StayData = { from: string; to: string; minNights: number; note: string | null };

export type DiffKind = "contract" | "period" | "room" | "rate" | "supplement" | "child_policy" | "cancellation" | "stay_rule";
export type DiffEntry = {
  kind: DiffKind;
  action: "new" | "changed" | "flagged" | "restored";
  hotel: string;
  contract: string;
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

  // ---- contracts
  type SheetContract = { row: number; prop: (typeof snap.properties)[number]; data: ContractData; ckey: string };
  const contracts = new Map<string, SheetContract>();
  for (const c of sheet.contracts) {
    const prop = hotelOf(TAB.contracts, c.row, c.hotel);
    if (!prop) continue;
    const ckey = contractKey(prop.name, c.contract);
    if (contracts.has(ckey)) {
      err(TAB.contracts, c.row, `Contract "${c.contract}" for ${prop.name} is listed twice (first on row ${contracts.get(ckey)!.row}).`);
      continue;
    }
    if (c.validFrom && c.validTo && c.validFrom > c.validTo) {
      err(TAB.contracts, c.row, "Valid from is after Valid to.");
      continue;
    }
    if (c.bookingFrom && c.bookingTo && c.bookingFrom > c.bookingTo) {
      err(TAB.contracts, c.row, "Booking from is after Booking to.");
      continue;
    }
    contracts.set(ckey, {
      row: c.row,
      prop,
      ckey,
      data: { propertyId: prop.id, name: c.contract, market: c.market, validFrom: c.validFrom, validTo: c.validTo, bookingFrom: c.bookingFrom, bookingTo: c.bookingTo, currency: c.currency, taxIncluded: c.taxIncluded, serviceChargeIncluded: c.serviceChargeIncluded, terms: c.terms, status: c.status },
    });
  }
  const contractFor = (tab: string, row: number, hotel: string, contract: string) => {
    const prop = hotelOf(tab, row, hotel);
    if (!prop) return null;
    const ckey = contractKey(prop.name, contract);
    const found = contracts.get(ckey);
    if (!found) {
      err(tab, row, `Contract "${contract}" for ${prop.name} is not on the Contracts tab (or its row there has an error).`);
      return null;
    }
    return found;
  };

  // ---- periods
  type SheetPeriod = { row: number; from: string; to: string; label: string; ckey: string };
  const periods = new Map<string, SheetPeriod>(); // ckey#period
  const periodsOf = new Map<string, SheetPeriod[]>();
  for (const p of sheet.periods) {
    const c = contractFor(TAB.periods, p.row, p.hotel, p.contract);
    if (!c) continue;
    if (p.from > p.to) {
      err(TAB.periods, p.row, "From is after To.");
      continue;
    }
    if ((c.data.validFrom && p.from < c.data.validFrom) || (c.data.validTo && p.to > c.data.validTo)) {
      err(TAB.periods, p.row, `Period "${p.label}" lies outside the contract's validity (${c.data.validFrom ?? "..."} to ${c.data.validTo ?? "..."}).`);
      continue;
    }
    const pk = `${c.ckey}#${normalName(p.label)}`;
    if (periods.has(pk)) {
      err(TAB.periods, p.row, `Period "${p.label}" is listed twice for this contract.`);
      continue;
    }
    const overlap = (periodsOf.get(c.ckey) ?? []).find((o) => p.from <= o.to && p.to >= o.from);
    if (overlap) {
      err(TAB.periods, p.row, `Period "${p.label}" overlaps "${overlap.label}" (row ${overlap.row}).`);
      continue;
    }
    const entry = { row: p.row, from: p.from, to: p.to, label: p.label, ckey: c.ckey };
    periods.set(pk, entry);
    periodsOf.set(c.ckey, [...(periodsOf.get(c.ckey) ?? []), entry]);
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
      diff.push({ kind: "room", action: "new", hotel: prop.name, contract: "", label: r.room });
      roomMap.set(k, { id: null, row: r.row, data });
    } else {
      const changed = !(same(e.category, data.category) && same(e.pricingUnit, data.pricingUnit) && same(e.units, data.units) && same(e.maxTotal, data.maxTotal) && same(e.maxAdults, data.maxAdults) && same(e.maxChildren, data.maxChildren) && same(e.maxExtraBeds, data.maxExtraBeds) && same(e.notes, data.notes));
      if (changed && existing.id !== null) {
        ops.push({ t: "room.update", id: existing.id, data });
        diff.push({ kind: "room", action: "changed", hotel: prop.name, contract: "", label: r.room });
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
    const ckey = contractKey(hits[0]!.name, b.contract);
    attempted.add(rateKey(`${ckey}#${normalName(b.period)}`, `${hits[0]!.id}#${normalName(b.room)}`, b.mealPlan, b.occupancy));
  }

  // existing open rates by the same key
  const contractById = new Map(snap.contracts.map((c) => [c.id, c]));
  const periodById = new Map(snap.periods.map((p) => [p.id, p]));
  const roomById = new Map(snap.rooms.map((r) => [r.id, r]));
  const existingRates = new Map<string, (typeof snap.rates)[number]>();
  for (const r of snap.rates) {
    const period = periodById.get(r.periodId);
    const contract = period && contractById.get(period.contractId);
    const room = roomById.get(r.roomId);
    if (!period || !contract || !room) continue;
    existingRates.set(rateKey(`${contract.key}#${normalName(period.label)}`, `${room.propertyId}#${normalName(room.name)}`, r.mealPlan, r.occupancy), r);
  }

  for (const r of sheet.rates) {
    const c = contractFor(TAB.rates, r.row, r.hotel, r.contract);
    if (!c) continue;
    const pk = `${c.ckey}#${normalName(r.period)}`;
    const rk = `${c.prop.id}#${normalName(r.room)}`;
    const key = rateKey(pk, rk, r.mealPlan, r.occupancy);
    attempted.add(key);
    const period = periods.get(pk);
    if (!period) {
      err(TAB.rates, r.row, `Period "${r.period}" is not on the Periods tab for this contract (or its row there has an error).`);
      continue;
    }
    const room = roomMap.get(rk);
    if (!room) {
      err(TAB.rates, r.row, `Room "${r.room}" is not on the Rooms tab for ${c.prop.name}.`);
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
    const roomRef: RoomRef = room.id !== null ? { id: room.id } : { propertyId: c.prop.id, name: room.data.name };
    const label = `${period.label} · ${r.room} · ${r.mealPlan ?? "unit"} ${r.occupancy}`;
    const existing = existingRates.get(key);
    const entryBase = { kind: "rate" as const, hotel: c.prop.name, contract: c.data.name, label };
    if (!existing) {
      ops.push({ t: "rate.create", ckey: c.ckey, period: period.label, roomRef, mealPlan: r.mealPlan, occupancy: r.occupancy, cents: r.cents, note: r.note, supersedeId: null });
      diff.push({ ...entryBase, action: "new", after: money(r.cents, c.data.currency) });
    } else if (existing.cents !== r.cents) {
      ops.push({ t: "rate.create", ckey: c.ckey, period: period.label, roomRef, mealPlan: r.mealPlan, occupancy: r.occupancy, cents: r.cents, note: r.note, supersedeId: existing.id });
      diff.push({ ...entryBase, action: "changed", before: money(existing.cents, c.data.currency), after: money(r.cents, c.data.currency) });
    } else if (existing.missing) {
      ops.push({ t: "rate.unflag", id: existing.id });
      diff.push({ ...entryBase, action: "restored", after: money(r.cents, c.data.currency) });
    }
  }

  // ---- contracts: create / update / flag, and period create / update
  const snapByKey = new Map(snap.contracts.map((c) => [c.key, c]));
  for (const c of contracts.values()) {
    const existing = snapByKey.get(c.ckey);
    const d = c.data;
    const base = { kind: "contract" as const, hotel: c.prop.name, contract: d.name, label: d.name };
    if (!existing) {
      ops.push({ t: "contract.create", ckey: c.ckey, data: d });
      diff.push({ ...base, action: "new" });
    } else {
      const changed: string[] = [];
      if (existing.market !== d.market) changed.push("market");
      if (existing.validFrom !== d.validFrom || existing.validTo !== d.validTo) changed.push("validity");
      if (existing.bookingFrom !== d.bookingFrom || existing.bookingTo !== d.bookingTo) changed.push("booking window");
      if (existing.currency !== d.currency) changed.push("currency");
      if (existing.taxIncluded !== d.taxIncluded) changed.push("tax flag");
      if (existing.serviceChargeIncluded !== d.serviceChargeIncluded) changed.push("service charge flag");
      if (existing.terms !== d.terms) changed.push("terms");
      if (existing.status !== d.status) changed.push(`status ${existing.status} to ${d.status}`);
      if (existing.source !== "SHEET") changed.push("now managed by the sheet");
      if (changed.length) {
        ops.push({ t: "contract.update", id: existing.id, data: d });
        diff.push({ ...base, action: "changed", after: changed.join(", ") });
      }
      if (existing.missing) {
        ops.push({ t: "contract.unflag", id: existing.id });
        diff.push({ ...base, action: "restored" });
      }
    }
    const existingPeriods = existing ? snap.periods.filter((p) => p.contractId === existing.id) : [];
    for (const p of periodsOf.get(c.ckey) ?? []) {
      const have = existingPeriods.find((e) => normalName(e.label) === normalName(p.label));
      if (!have) {
        ops.push({ t: "period.create", ckey: c.ckey, label: p.label, from: p.from, to: p.to });
        diff.push({ kind: "period", action: "new", hotel: c.prop.name, contract: d.name, label: p.label, after: `${p.from} to ${p.to}` });
      } else if (have.validFrom !== p.from || have.validTo !== p.to) {
        ops.push({ t: "period.update", id: have.id, from: p.from, to: p.to });
        diff.push({ kind: "period", action: "changed", hotel: c.prop.name, contract: d.name, label: p.label, before: `${have.validFrom} to ${have.validTo}`, after: `${p.from} to ${p.to}` });
      }
    }
  }
  // Never flag anything from a sheet that yielded no valid contract at all (an empty or broken fetch must not flag everything)
  if (contracts.size > 0) {
    for (const ex of snap.contracts) {
      if (ex.source === "SHEET" && !contracts.has(ex.key) && !ex.missing) {
        const prop = snap.properties.find((p) => p.id === ex.propertyId);
        ops.push({ t: "contract.flag", id: ex.id });
        diff.push({ kind: "contract", action: "flagged", hotel: prop?.name ?? "", contract: ex.name, label: ex.name });
      }
    }
    for (const [key, ex] of existingRates) {
      const period = periodById.get(ex.periodId)!;
      const contract = contractById.get(period.contractId)!;
      if (!contracts.has(contract.key) || attempted.has(key) || ex.missing) continue;
      const room = roomById.get(ex.roomId)!;
      const prop = snap.properties.find((p) => p.id === contract.propertyId);
      ops.push({ t: "rate.flag", id: ex.id });
      diff.push({ kind: "rate", action: "flagged", hotel: prop?.name ?? "", contract: contract.name, label: `${period.label} · ${room.name} · ${ex.mealPlan ?? "unit"} ${ex.occupancy}`, before: money(ex.cents, contract.currency) });
    }
  }

  // ---- supplements, child policy, cancellation and stay rules (only when their tab is present)
  const present = new Set(sheet.tabsPresent);
  const existingBy = <T extends { contractId: number }>(rows: T[]) => {
    const m = new Map<number, T[]>();
    for (const r of rows) m.set(r.contractId, [...(m.get(r.contractId) ?? []), r]);
    return m;
  };
  type Keyed<D> = { tab: string; row: number; c: SheetContract; key: string; data: D };
  const diffSet = <D, E extends { id: number; contractId: number }>(
    kind: DiffKind,
    sheetRows: Keyed<D>[],
    existing: E[],
    keyOfExisting: (e: E) => string,
    equal: (e: E, d: D) => boolean,
    create: (ckey: string, d: D) => Op,
    update: (id: number, d: D) => Op,
    describe: (d: D) => string,
  ) => {
    const seen = new Set<string>();
    const byContract = existingBy(existing);
    for (const s of sheetRows) {
      const full = `${s.c.ckey}#${s.key}`;
      if (seen.has(full)) {
        err(s.tab, s.row, "This line is listed twice for the contract.");
        continue;
      }
      seen.add(full);
      const exContract = snapByKey.get(s.c.ckey);
      const have = exContract ? (byContract.get(exContract.id) ?? []).find((e) => keyOfExisting(e) === s.key) : undefined;
      const entry = { kind, hotel: s.c.prop.name, contract: s.c.data.name, label: describe(s.data) };
      if (!have) {
        ops.push(create(s.c.ckey, s.data));
        diff.push({ ...entry, action: "new" });
      } else if (!equal(have, s.data)) {
        ops.push(update(have.id, s.data));
        diff.push({ ...entry, action: "changed" });
      }
    }
    // Lines that disappeared are reported (flagged) but not deleted
    for (const sc of contracts.values()) {
      const exContract = snapByKey.get(sc.ckey);
      if (!exContract) continue;
      for (const e of byContract.get(exContract.id) ?? []) {
        if (!seen.has(`${sc.ckey}#${keyOfExisting(e)}`)) {
          diff.push({ kind, action: "flagged", hotel: sc.prop.name, contract: sc.data.name, label: keyOfExisting(e) });
        }
      }
    }
  };

  if (present.has(TAB.supplements)) {
    const rows: Keyed<SupplementData>[] = [];
    for (const s of sheet.supplements) {
      const c = contractFor(TAB.supplements, s.row, s.hotel, s.contract);
      if (c) rows.push({ tab: TAB.supplements, row: s.row, c, key: `${s.kind}|${normalName(s.label ?? "")}|${s.appliesOn ?? ""}`, data: { kind: s.kind, label: s.label, cents: s.cents, unit: s.unit, compulsory: s.compulsory, appliesOn: s.appliesOn, note: s.note } });
    }
    diffSet("supplement", rows, snap.supplements, (e) => `${e.kind}|${normalName(e.label ?? "")}|${e.appliesOn ?? ""}`,
      (e, d) => e.cents === d.cents && e.unit === d.unit && e.compulsory === d.compulsory && e.note === d.note,
      (ckey, row) => ({ t: "supplement.create", ckey, row }), (id, row) => ({ t: "supplement.update", id, row }), (d) => `${d.kind}${d.label ? ` (${d.label})` : ""}`);
  }
  if (present.has(TAB.childPolicy)) {
    const rows: Keyed<ChildData>[] = [];
    for (const s of sheet.childPolicy) {
      const c = contractFor(TAB.childPolicy, s.row, s.hotel, s.contract);
      if (c) rows.push({ tab: TAB.childPolicy, row: s.row, c, key: `${s.appliesTo}|${s.ageFrom}|${s.ageTo}|${s.bed ?? ""}|${s.mealPlan ?? ""}`, data: { appliesTo: s.appliesTo, ageFrom: s.ageFrom, ageTo: s.ageTo, bed: s.bed, mealPlan: s.mealPlan, charge: s.charge, percent: s.percent, cents: s.cents, note: s.note } });
    }
    diffSet("child_policy", rows, snap.childPolicy, (e) => `${e.appliesTo}|${e.ageFrom}|${e.ageTo}|${e.bed ?? ""}|${e.mealPlan ?? ""}`,
      (e, d) => e.charge === d.charge && e.percent === d.percent && e.cents === d.cents && e.note === d.note,
      (ckey, row) => ({ t: "child.create", ckey, row }), (id, row) => ({ t: "child.update", id, row }), (d) => `${d.appliesTo} ages ${d.ageFrom}-${d.ageTo}${d.bed ? ` ${d.bed}` : ""}`);
  }
  if (present.has(TAB.rules)) {
    const cancels: Keyed<CancellationData>[] = [];
    for (const s of sheet.cancellations) {
      const c = contractFor(TAB.rules, s.row, s.hotel, s.contract);
      if (c) cancels.push({ tab: TAB.rules, row: s.row, c, key: `${normalName(s.period ?? "")}|${s.withinDays}`, data: { period: s.period, withinDays: s.withinDays, penaltyPercent: s.penaltyPercent, basis: s.basis, note: s.note } });
    }
    diffSet("cancellation", cancels, snap.cancellations, (e) => `${normalName(e.period ?? "")}|${e.withinDays}`,
      (e, d) => e.penaltyPercent === d.penaltyPercent && e.basis === d.basis && e.note === d.note,
      (ckey, row) => ({ t: "cancellation.create", ckey, row }), (id, row) => ({ t: "cancellation.update", id, row }), (d) => `${d.withinDays} days${d.period ? `, ${d.period}` : ""}`);
    const stays: Keyed<StayData>[] = [];
    for (const s of sheet.stayRules) {
      const c = contractFor(TAB.rules, s.row, s.hotel, s.contract);
      if (c) stays.push({ tab: TAB.rules, row: s.row, c, key: `${s.from}|${s.to}`, data: { from: s.from, to: s.to, minNights: s.minNights, note: s.note } });
    }
    diffSet("stay_rule", stays, snap.stayRules, (e) => `${e.from}|${e.to}`,
      (e, d) => e.minNights === d.minNights && e.note === d.note,
      (ckey, row) => ({ t: "stay.create", ckey, row }), (id, row) => ({ t: "stay.update", id, row }), (d) => `${d.from} to ${d.to}: minimum ${d.minNights} nights`);
  }

  const counts: Record<string, number> = { errors: errors.length };
  for (const d of diff) counts[`${d.kind}.${d.action}`] = (counts[`${d.kind}.${d.action}`] ?? 0) + 1;
  return { ops, diff, errors, counts };
}
