/** The welcome screens shown before the sign-in page (ADR 0039). Pure: safe in server and client code. */

export const SPLASH_DESIGNS = ["FULL_BLEED", "ARCH", "POSTCARD", "JOURNEY"] as const;
export type SplashDesign = (typeof SPLASH_DESIGNS)[number];

export const SPLASH_LABEL: Record<SplashDesign, string> = {
  FULL_BLEED: "Full bleed: the photo fills the screen",
  ARCH: "The arch: red panel and the photo in an arch",
  POSTCARD: "Postcard: a tilted card on cream",
  JOURNEY: "The journey: the photo above a quote, confirm, travel track",
};

/** A Settings value, or a `?splash=` preview, as a design; anything else (including "NONE") is no splash. */
export function parseSplash(value: unknown): SplashDesign | null {
  const text = typeof value === "string" ? value.trim().toUpperCase() : "";
  return (SPLASH_DESIGNS as readonly string[]).includes(text) ? (text as SplashDesign) : null;
}

/** The cookie that says this browser has seen the splash this session (a session cookie, not kept after the browser closes). */
export const SPLASH_COOKIE = "splash_seen";

/** How often the welcome screen shows (ADR 0039): every time the sign-in page opens, or once in a browser session. */
export type SplashFrequency = "EVERY_VISIT" | "SESSION";

/**
 * What to show. A preview (`?splash=ARCH`) always shows. Otherwise: nothing where the sign-in page carries a message that must be read (just signed out,
 * a password reset, a registration: `quiet`); the Settings design on every visit, or once per browser session (`seen` is whether the session cookie is there).
 */
export function chooseSplash(setting: unknown, preview: string | undefined, seen: boolean, frequency: unknown = "EVERY_VISIT", quiet = false): SplashDesign | null {
  const forced = parseSplash(preview);
  if (forced) return forced;
  const design = parseSplash(setting);
  if (!design || quiet) return null;
  return frequency === "SESSION" && seen ? null : design;
}
