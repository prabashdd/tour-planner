/**
 * Links that stand in for photos in a document (ADR 0013). Google's terms do not let us keep its pictures, and the photographers own them, so a
 * document points to the place's page on Google Maps instead. The link is built from the name: it needs no key, calls nothing and stores nothing of Google's.
 */

/** Google Maps search for a place by name, with its destination and the country to steer it to the right one. */
export function mapsLink(name: string, destination?: string | null): string {
  const query = [name, destination, "Sri Lanka"].filter((p): p is string => !!p && p.trim() !== "").join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export { websiteLink } from "@/modules/masterdata";
