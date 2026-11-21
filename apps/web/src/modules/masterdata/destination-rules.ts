/**
 * The old destination list mixes real places with things that are not places. Two kinds are recognised by name:
 *
 * - MILEAGE: price adjustments typed in as destinations ("Add 100Km", "Add. 15 Miles", "Less 20 Km", "Extra Mileage 16 Km",
 *   "Vehicle Provided For Up To 80 Km Max", "Airport To Colombo Fixed"). They are not imported at all (with their distance rows).
 * - NOT_A_PLACE: route variants ("Bentota Via Hiway"), event, yard and garage entries, activities and hotel names. They are
 *   imported but inactive, so nobody plans a stay "in" them; Head Office can switch one back on.
 */
export type DestinationKind = "MILEAGE" | "NOT_A_PLACE" | "PLACE";

const MILEAGE = [
  /^(add\.?|additional|addtional|extra mileage|less)\b.*(\d|\s)(km|kms|miles?|mileage)\b/i,
  /^less mileage$/i,
  /^vehicle provided for up to/i,
  /^airport to colombo fixed$/i,
];

const NOT_A_PLACE = [
  /\bvia\b/i,
  /hiway exit$/i,
  /perahera$/i,
  /^(garage|yard)$/i,
  /^(white water rafting|tea plantation|round tour restaurant)$/i,
  /^elephant safari in\b/i,
  /\bhotel$/i,
  /^(amaya hills|ozo colombo)$/i,
];

export function classifyDestination(name: string): DestinationKind {
  const n = name.trim();
  if (MILEAGE.some((r) => r.test(n))) return "MILEAGE";
  if (NOT_A_PLACE.some((r) => r.test(n))) return "NOT_A_PLACE";
  return "PLACE";
}
