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
