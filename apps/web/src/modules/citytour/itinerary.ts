import type { CityTourRef, CityTourStop } from "./rules";

/**
 * The mini itinerary of a city tour (ADR 0016), in the same shape as the day's itinerary: lines with a time and a text. The body is built from the stops
 * that are on the tour (so an unticked on-request stop is left out and the times close up), and the Agent may reword any line for one quotation.
 */

/** A line of the mini itinerary: minutes from the start of the tour (null = a line with no time, such as the opening and closing words) and the words. */
export type BodyLine = { offsetMin: number | null; text: string };

/** The Agent's own wording for one quotation, by "intro", "closing" or a stop's id. */
export type TextOverrides = Readonly<Record<string, string>>;

const SLOT = 5;

/** Minutes at each stop: its own, else an equal share (in 5-minute steps, at least 15) of what is left of the tour's length. */
export function stopMinutes(tour: Pick<CityTourRef, "durationMinutes">, stops: readonly Pick<CityTourStop, "visitMinutes">[]): number[] {
  const own = stops.reduce((sum, s) => sum + (s.visitMinutes ?? 0), 0);
  const blanks = stops.filter((s) => s.visitMinutes === null).length;
  const share = blanks ? Math.max(15, Math.floor(Math.max(0, tour.durationMinutes - own) / blanks / SLOT) * SLOT) : 0;
  return stops.map((s) => s.visitMinutes ?? share);
}

/** What a stop says in the itinerary by default, after its name. */
export const standardStopText = (stop: Pick<CityTourStop, "itineraryText">): string => stop.itineraryText?.trim() ?? "";

export function tourBody(
  tour: Pick<CityTourRef, "durationMinutes" | "introText" | "closingText">,
  stopsOnTour: readonly CityTourStop[],
  overrides: TextOverrides = {},
): BodyLine[] {
  const lines: BodyLine[] = [];
  const intro = (overrides.intro ?? tour.introText ?? "").trim();
  if (intro) lines.push({ offsetMin: null, text: intro });
  const minutes = stopMinutes(tour, stopsOnTour);
  let at = 0;
  for (const [i, s] of stopsOnTour.entries()) {
    const words = (overrides[String(s.id)] ?? standardStopText(s)).trim();
    const note = s.paidOnSite ? " (entrance paid at the site)" : "";
    lines.push({ offsetMin: at, text: `${s.name}${note}${words ? `: ${words}` : ""}` });
    at += minutes[i]!;
  }
  const closing = (overrides.closing ?? tour.closingText ?? "").trim();
  if (closing) lines.push({ offsetMin: null, text: closing });
  return lines;
}
