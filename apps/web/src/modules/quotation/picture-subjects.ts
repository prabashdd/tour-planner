import type { Plan } from "./plan";

/**
 * What a trip has uploaded pictures for (ADR 0025): the destinations by the name a day shows as its place, the planned activities by id (to their attraction),
 * and the vehicle type's name. The Itinerary PDF and the client link look the pictures up for these.
 */
export type PictureSubjects = {
  /** The destination's name as a day's `location`, to its id in master data. */
  destinations: Record<string, number>;
  /** A planned activity's id (the one the day's timeline carries) to its attraction's id. */
  activities: Record<string, number>;
  /** The vehicle type the trip is priced for, by name; null for a stay-only trip. */
  vehicleTypeName: string | null;
};

export function pictureSubjects(plan: Plan, destinationNames: readonly { id: number; name: string }[], vehicleTypeName: string | null): PictureSubjects {
  const chosen = new Set(plan.destinations.map((d) => d.destinationId));
  return {
    destinations: Object.fromEntries(destinationNames.filter((d) => chosen.has(d.id)).map((d) => [d.name, d.id])),
    activities: Object.fromEntries(plan.activities.flatMap((a) => (a.attractionId ? [[a.id, a.attractionId] as const] : []))),
    vehicleTypeName: plan.tripType === "ACCOMMODATION_ONLY" ? null : vehicleTypeName,
  };
}
