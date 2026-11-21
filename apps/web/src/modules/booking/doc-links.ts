/**
 * Links that stand in for photos in a document (ADR 0013). Google's terms do not let us keep its pictures, and the photographers own them, so a
 * document points to the place's page on Google Maps instead. The link is built from the name: it needs no key, calls nothing and stores nothing of Google's.
 */

/** Google Maps search for a place by name, with its destination and the country to steer it to the right one. */
export function mapsLink(name: string, destination?: string | null): string {
  const query = [name, destination, "Sri Lanka"].filter((p): p is string => !!p && p.trim() !== "").join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/** A hotel's own website as an absolute link, or null when it has none (master data holds it as typed: "www.example.com" is common). */
export function websiteLink(site: string | null | undefined): string | null {
  const s = site?.trim();
  if (!s) return null;
  const withScheme = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try {
    const url = new URL(withScheme);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}
