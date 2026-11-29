import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { getDestinationInfo } from "@/modules/masterdata/server";
import { getSetting } from "@/modules/settings/server";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import { inSeason, type ChargeKind, type ChargeRules, type CityTourRef, type StopKind } from "./rules";
import * as t from "./schema";

/** Read side of the city tours module: what the planner offers and prices, and what Head Office edits. */

const months = (m: readonly number[] | null): number[] => [...(m ?? [])].sort((a, b) => a - b);

async function load(db: DbOrTx, where: ReturnType<typeof and> | undefined): Promise<CityTourRef[]> {
  const tours = await db.select().from(t.cityTour).where(where).orderBy(asc(t.cityTour.sort), asc(t.cityTour.name));
  if (!tours.length) return [];
  const ids = tours.map((x) => x.id);
  const [extra, stops] = await Promise.all([
    db.select().from(t.cityTourDestination).where(inArray(t.cityTourDestination.tourId, ids)),
    db.select().from(t.cityTourStop).where(inArray(t.cityTourStop.tourId, ids)).orderBy(asc(t.cityTourStop.sort), asc(t.cityTourStop.id)),
  ]);
  const info = await getDestinationInfo([...tours.map((x) => x.destinationId), ...extra.map((x) => x.destinationId)], db);
  const nameOf = (id: number) => info.get(id)?.name ?? `Destination ${id}`;
  return tours
    .map((tour): CityTourRef => {
      const others = extra.filter((e) => e.tourId === tour.id).map((e) => e.destinationId).filter((d) => d !== tour.destinationId).sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
      const destinationIds = [tour.destinationId, ...others];
      return {
        id: tour.id,
        name: tour.name,
        destinationId: tour.destinationId,
        destinationName: nameOf(tour.destinationId),
        destinationIds,
        destinationNames: destinationIds.map(nameOf),
        durationMinutes: tour.durationMinutes,
        distanceKm: tour.distanceKm === null ? null : Number(tour.distanceKm),
        description: tour.description,
        agentNote: tour.agentNote,
        introText: tour.introText,
        closingText: tour.closingText,
        seasonMonths: months(tour.seasonMonths),
        active: tour.active,
        sort: tour.sort,
        stops: stops
          .filter((s) => s.tourId === tour.id)
          .map((s) => ({
            id: s.id,
            name: s.name,
            kind: s.kind as StopKind,
            fees: {
              FOREIGN: { adult: s.feeForeignCents, child: s.feeForeignChildCents },
              SAARC: { adult: s.feeSaarcCents, child: s.feeSaarcChildCents },
              LOCAL: { adult: s.feeLocalCents, child: s.feeLocalChildCents },
            },
            groupFeeCents: s.groupFeeCents,
            groupSize: s.groupSize,
            taxIncluded: s.taxIncluded,
            chargeKind: s.chargeKind as ChargeKind,
            paidOnSite: s.paidOnSite,
            preTicked: s.preTicked,
            seasonMonths: months(s.seasonMonths),
            notes: s.notes,
            itineraryText: s.itineraryText,
            visitMinutes: s.visitMinutes,
          })),
      };
    })
    .sort((a, b) => a.destinationName.localeCompare(b.destinationName) || a.name.localeCompare(b.name));
}

/** Tours by id, active or not (a quotation that already holds a tour keeps pricing it). */
export async function getCityTours(ids: readonly number[], db: DbOrTx = getDb()): Promise<Map<number, CityTourRef>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  const rows = await load(db, inArray(t.cityTour.id, unique));
  return new Map(rows.map((r) => [r.id, r]));
}

/**
 * The tours to suggest where the group is (these destinations) on a date: the tour is on offer and in season, and one of the destinations it is in,
 * among these, is flagged as having a city tour. A tour in several destinations is listed once.
 */
export async function cityToursAt(destinationIds: readonly number[], onDate?: string, db: DbOrTx = getDb()): Promise<CityTourRef[]> {
  const unique = [...new Set(destinationIds)];
  if (!unique.length || !(await getSetting("citytour.suggest_in_planner", db))) return [];
  const alsoIn = sql`${t.cityTour.id} in (select tour_id from ${t.cityTourDestination} where destination_id in (${sql.join(unique.map((d) => sql`${d}`), sql`, `)}))`;
  const tours = await load(db, and(eq(t.cityTour.active, true), or(inArray(t.cityTour.destinationId, unique), alsoIn)));
  if (!tours.length) return [];
  const info = await getDestinationInfo(tours.flatMap((x) => x.destinationIds), db);
  const here = new Set(unique);
  return tours.filter((tour) => (!onDate || inSeason(tour.seasonMonths, onDate)) && tour.destinationIds.some((d) => here.has(d) && info.get(d)?.cityTourAvailable === true && info.get(d)?.active === true));
}

/** Every tour, for the Head Office list. */
export async function listCityToursAdmin(db: DbOrTx = getDb()): Promise<CityTourRef[]> {
  return load(db, undefined);
}

/** The rules of Settings > City tours, read together. */
export async function loadChargeRules(db: DbOrTx = getDb()): Promise<ChargeRules> {
  const [saarcBlankUsesForeign, localBlankIsFree, childBlankUsesAdult, groupSize, groupCountsChildren] = await Promise.all([
    getSetting("citytour.saarc_blank_same_as_foreign", db),
    getSetting("citytour.local_blank_is_free", db),
    getSetting("citytour.child_blank_same_as_adult", db),
    getSetting("citytour.group_size", db),
    getSetting("citytour.group_counts_children", db),
  ]);
  return { saarcBlankUsesForeign, localBlankIsFree, childBlankUsesAdult, groupSize, groupCountsChildren };
}
