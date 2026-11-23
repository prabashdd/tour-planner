/**
 * The uploaded pictures a trip shows (ADR 0025): per day the destination's picture (on the first day in that destination) and the picture of each planned
 * attraction, and the vehicle's. Shared by the Itinerary PDF and the client link; each picture is the first one Head Office uploaded for its subject.
 */
import { pictureRefs, vehicleTypeByName } from "@/modules/masterdata/server";
import type { ItineraryDay } from "@/modules/quotation";
import type { PictureSubjects } from "@/modules/quotation/server";
import { getDb, type DbOrTx } from "@/modules/shared/server";

export type TripPicture = { imageId: number; label: string };
export type TripPictures = { days: Record<number, TripPicture[]>; vehicle: TripPicture | null };

/** Most pictures shown for one day: its destination and the first attractions. */
const PER_DAY = 3;

export const NO_PICTURES: TripPictures = { days: {}, vehicle: null };

/** `vehicleId` is the booked vehicle when there is one; otherwise the picture is the vehicle type's. */
export async function tripPictures(days: readonly ItineraryDay[], subjects: PictureSubjects, vehicleId: number | null = null, db: DbOrTx = getDb()): Promise<TripPictures> {
  const destinationIds = Object.values(subjects.destinations);
  const attractionIds = Object.values(subjects.activities);
  const type = subjects.vehicleTypeName ? await vehicleTypeByName(subjects.vehicleTypeName, db) : null;
  const [destinations, attractions, ownVehicle, typeVehicle] = await Promise.all([
    pictureRefs("destination", destinationIds, db),
    pictureRefs("attraction", attractionIds, db),
    vehicleId ? pictureRefs("vehicle", [vehicleId], db) : Promise.resolve(new Map()),
    type ? pictureRefs("vehicle_type", [type.id], db) : Promise.resolve(new Map()),
  ]);

  const out: TripPictures = { days: {}, vehicle: null };
  const shownDestinations = new Set<number>();
  for (const day of days) {
    const list: TripPicture[] = [];
    const destinationId = subjects.destinations[day.location];
    const place = destinationId ? destinations.get(destinationId) : undefined;
    if (destinationId && place && !shownDestinations.has(destinationId)) {
      shownDestinations.add(destinationId);
      list.push({ imageId: place.imageId, label: day.location });
    }
    const seen = new Set<number>();
    for (const entry of day.timeline) {
      const attractionId = entry.activity ? subjects.activities[entry.activity.id] : undefined;
      const ref = attractionId ? attractions.get(attractionId) : undefined;
      if (entry.activity && attractionId && ref && !seen.has(attractionId)) {
        seen.add(attractionId);
        list.push({ imageId: ref.imageId, label: entry.activity.name });
      }
    }
    if (list.length) out.days[day.dayNumber] = list.slice(0, PER_DAY);
  }
  const vehicle = (vehicleId ? ownVehicle.get(vehicleId) : undefined) ?? (type ? typeVehicle.get(type.id) : undefined);
  if (vehicle) out.vehicle = { imageId: vehicle.imageId, label: subjects.vehicleTypeName ?? "Vehicle" };
  return out;
}

/** The ids of all pictures in a set, to check that a picture asked for belongs to the trip. */
export function pictureIds(pictures: TripPictures): Set<number> {
  const ids = new Set<number>(Object.values(pictures.days).flatMap((list) => list.map((p) => p.imageId)));
  if (pictures.vehicle) ids.add(pictures.vehicle.imageId);
  return ids;
}
