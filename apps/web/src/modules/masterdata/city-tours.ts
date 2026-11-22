import { and, asc, eq, inArray } from "drizzle-orm";
import type { Cents } from "@/modules/shared";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import * as t from "./schema";

/**
 * City tours (ADR 0014): a tour of a destination with a list of stops. Read facade for the planner and pure charging rules; Head Office edits them in
 * Master data > City tours (manage-city-tours.ts).
 */

export type FeeClassKey = "FOREIGN" | "SAARC" | "LOCAL";
export type StopKind = "DEFAULT" | "ON_REQUEST";

export type CityTourStop = {
  id: number;
  name: string;
  kind: StopKind;
  /** US cents per guest by nationality class; null = not entered yet. A Foreign fee of 0 means free of charge for everyone. */
  fees: { FOREIGN: Cents; SAARC: Cents | null; LOCAL: Cents | null };
  /** The fee already includes VAT, so the guest entry tax is not added. */
  taxIncluded: boolean;
  notes: string | null;
};

export type CityTourRef = {
  id: number;
  name: string;
  destinationId: number;
  destinationName: string;
  durationMinutes: number;
  description: string | null;
  active: boolean;
  stops: CityTourStop[];
};

async function load(db: DbOrTx, where: ReturnType<typeof and> | undefined): Promise<CityTourRef[]> {
  const tours = await db
    .select({ tour: t.cityTour, destination: t.destination.name })
    .from(t.cityTour)
    .innerJoin(t.destination, eq(t.destination.id, t.cityTour.destinationId))
    .where(where)
    .orderBy(asc(t.destination.name), asc(t.cityTour.sort), asc(t.cityTour.name));
  if (!tours.length) return [];
  const stops = await db
    .select()
    .from(t.cityTourStop)
    .where(inArray(t.cityTourStop.tourId, tours.map((x) => x.tour.id)))
    .orderBy(asc(t.cityTourStop.sort), asc(t.cityTourStop.id));
  return tours.map(({ tour, destination }) => ({
    id: tour.id,
    name: tour.name,
    destinationId: tour.destinationId,
    destinationName: destination,
    durationMinutes: tour.durationMinutes,
    description: tour.description,
    active: tour.active,
    stops: stops
      .filter((s) => s.tourId === tour.id)
      .map((s) => ({ id: s.id, name: s.name, kind: s.kind as StopKind, fees: { FOREIGN: s.feeForeignCents, SAARC: s.feeSaarcCents, LOCAL: s.feeLocalCents }, taxIncluded: s.taxIncluded, notes: s.notes })),
  }));
}

/** Tours by id, active or not (a quotation that already holds a tour keeps pricing it). */
export async function getCityTours(ids: readonly number[], db: DbOrTx = getDb()): Promise<Map<number, CityTourRef>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  const rows = await load(db, inArray(t.cityTour.id, unique));
  return new Map(rows.map((r) => [r.id, r]));
}

/** The tours to suggest for these destinations: the destination is flagged as having a city tour and the tour is active. */
export async function cityToursAt(destinationIds: readonly number[], db: DbOrTx = getDb()): Promise<CityTourRef[]> {
  const unique = [...new Set(destinationIds)];
  if (!unique.length) return [];
  return load(db, and(inArray(t.cityTour.destinationId, unique), eq(t.cityTour.active, true), eq(t.destination.active, true), eq(t.destination.cityTourAvailable, true)));
}

/** Every tour, for the Head Office list. */
export async function listCityToursAdmin(db: DbOrTx = getDb()): Promise<CityTourRef[]> {
  return load(db, undefined);
}

export type StopCharge = { stopId: number; name: string; unitCents: Cents; /** The guest entry tax applies (the fee does not already include VAT). */ taxable: boolean };

export type CityTourCharges = {
  /** The stops on this tour: every DEFAULT stop and the ON_REQUEST ones that were ticked, in order. */
  stops: CityTourStop[];
  /** What is charged, per guest, one line per stop that costs something. */
  charges: StopCharge[];
  /** Stops on the tour that are free of charge. */
  freeStops: string[];
  /** Stops that cost something but have no fee for this guest's class yet. */
  missing: string[];
};

/**
 * What a city tour costs a guest of this fee class: each stop that costs something is its own charge (FR-7.11); free stops cost nothing;
 * a stop with no fee entered for the class cannot be priced (it is reported, not guessed).
 */
export function cityTourCharges(tour: Pick<CityTourRef, "stops">, requestedStopIds: readonly number[], feeClass: FeeClassKey): CityTourCharges {
  const asked = new Set(requestedStopIds);
  const stops = tour.stops.filter((s) => s.kind === "DEFAULT" || asked.has(s.id));
  const charges: StopCharge[] = [];
  const freeStops: string[] = [];
  const missing: string[] = [];
  for (const s of stops) {
    if (s.fees.FOREIGN === 0) {
      freeStops.push(s.name);
      continue;
    }
    const fee = s.fees[feeClass];
    if (fee === null) missing.push(s.name);
    else if (fee === 0) freeStops.push(s.name);
    else charges.push({ stopId: s.id, name: s.name, unitCents: fee, taxable: !s.taxIncluded });
  }
  return { stops, charges, freeStops, missing };
}
