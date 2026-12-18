/**
 * The day-by-day itinerary and what realistically fits in each day (FR-2.5, FR-2.6, FR-7.2, FR-8.1). Pure: the service
 * passes in the facts (distances, hotel times, how long each place takes) and gets back a timeline per day.
 *
 * Assumptions, stated once so the Agent and Head Office can see them (ADR 0006):
 * - touring runs from 08:00 to 18:00 (no touring after dark);
 * - after landing, 60 minutes to clear the airport, then the transfer to the first hotel;
 * - the guest should be at the airport 3 hours before departure, so the last day ends that much earlier plus the transfer;
 * - one hour is kept for lunch on a day with at least 5 hours to use;
 * - where no road time is known, 40 km/h is assumed.
 */

export const DAY_START_MIN = 8 * 60;
export const DAY_END_MIN = 18 * 60;
export const AIRPORT_PROCESSING_MIN = 60;
export const AIRPORT_CHECKIN_BUFFER_MIN = 180;
export const LUNCH_MIN = 60;
export const ASSUMED_SPEED_KMH = 40;

export const toMinutes = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
export const toHhmm = (minutes: number): string => {
  const m = Math.max(0, Math.round(minutes));
  return `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/** Driving time for a distance: the recorded duration, else the distance at the assumed speed. */
export function driveMinutes(km: number, recordedMinutes: number | null): number {
  return recordedMinutes ?? Math.round((km / ASSUMED_SPEED_KMH) * 60);
}

/** The lines a day shows while its flight time is not known; a document built after the flights are entered swaps them for the real times. */
export const MEET_TBC_TEXT = "Meet the guest at the airport (flight time to be confirmed)";
export const AIRPORT_TBC_TEXT = "Transfer to the airport (flight time to be confirmed)";

export type DayFacts = {
  date: string;
  dayNumber: number;
  isFirst: boolean;
  isLast: boolean;
  /** Where the night is spent (the last day: where the trip ends). */
  locationName: string;
  /** The guest lands at this local time (first day). */
  arrivalTime: string | null;
  /** Transfer from the airport to the first stop (first day) in minutes, and its distance. */
  arrivalTransferMin: number;
  arrivalKm?: number;
  /** True when the time above is the Settings' standard, not a flight: it plans the day but is never shown as a time (ADR 0035). */
  arrivalAssumed?: boolean;
  departureTime: string | null;
  departureAssumed?: boolean;
  /** Transfer to the airport (last day) in minutes, and its distance. */
  departureTransferMin: number;
  departureKm?: number;
  /** The drive from the previous destination, when this day changes destination. */
  move: { fromName: string; km: number; minutes: number } | null;
  /** The hotel the guest wakes in (checks out of on a move or departure day) and the one they reach. */
  checkOutOf: { name: string; time: string | null } | null;
  checkInTo: { name: string; time: string | null } | null;
  mealPlan: string | null;
  mealPlanName: string | null;
  outsideKm: number;
  /** The default distances driven this day: the garage and airport drives of the first and last day (ADR 0051). */
  defaultKm?: number;
  /** The distance driven for the city tours ticked this day (ADR 0053). */
  cityTourKm?: number;
  /** The extra meal bought outside the hotel on the arrival or departure day ("breakfast", "lunch", "dinner"). */
  outsideMeal?: string | null;
  /** The special requests held this day, in words. */
  specials?: string[];
  extraKm: number;
  activities: { id: string; name: string; minutes: number; note?: string; details?: { offsetMin: number | null; text: string }[] }[];
  /** The Agent's own note for the day. */
  agentNote?: string;
  guide: string | null;
  vehicle: string | null;
};

/**
 * One line of a day. A city tour also carries its mini itinerary (ADR 0016): `details`, lines in this same shape, and `title`, the line without the list of
 * stops, for pages that show the details instead of the list.
 */
export type TimelineEntry = {
  time: string | null;
  text: string;
  flag?: "late" | "tight";
  title?: string;
  details?: { time: string | null; text: string }[];
  /** For a planned activity: its id in the plan and its name, so the booking can make a service voucher for it (Phase 6). */
  activity?: { id: string; name: string };
};

export type ItineraryDay = {
  date: string;
  dayNumber: number;
  title: string;
  location: string;
  timeline: TimelineEntry[];
  mealPlanName: string | null;
  mealNote: string | null;
  /** The conference or gala dinner held this day, with what it includes and the add-ons chosen (ADR 0049). Missing on a quotation priced before it existed. */
  specials?: string[];
  agentNote: string | null;
  vehicle: string | null;
  guide: string | null;
  totalKm: number;
  /** Minutes available for sightseeing, before and after drives and lunch. */
  windowMinutes: number;
  usedMinutes: number;
  fits: boolean;
  /** Activities that do not fit, by id (FR-2.6, FR-7.2). */
  notFitting: string[];
  warnings: string[];
};

export type DayWindow = { startMin: number; endMin: number; driveMin: number; lunchMin: number; availableMin: number };

/** The usable time in a day: from when the guest is free to when they must stop, less the drive and lunch. */
export function dayWindow(d: Pick<DayFacts, "isFirst" | "isLast" | "arrivalTime" | "arrivalTransferMin" | "departureTime" | "departureTransferMin" | "move">): DayWindow {
  let startMin = DAY_START_MIN;
  let endMin = DAY_END_MIN;
  if (d.isFirst && d.arrivalTime) startMin = Math.max(startMin, toMinutes(d.arrivalTime) + AIRPORT_PROCESSING_MIN + d.arrivalTransferMin);
  if (d.isLast && d.departureTime) endMin = Math.min(endMin, toMinutes(d.departureTime) - AIRPORT_CHECKIN_BUFFER_MIN - d.departureTransferMin);
  const driveMin = d.move?.minutes ?? 0;
  const gross = Math.max(0, endMin - startMin);
  const lunchMin = gross - driveMin >= 5 * 60 ? LUNCH_MIN : 0;
  return { startMin, endMin, driveMin, lunchMin, availableMin: Math.max(0, gross - driveMin - lunchMin) };
}

/** Would an activity of `minutes` still fit after what the day already holds? Used to flag suggestions (FR-2.6). */
export function activityFits(window: DayWindow, alreadyUsedMin: number, minutes: number): boolean {
  return alreadyUsedMin + minutes <= window.availableMin;
}

export function buildItineraryDay(d: DayFacts): ItineraryDay {
  const w = dayWindow(d);
  const timeline: TimelineEntry[] = [];
  const warnings: string[] = [];
  const notFitting: string[] = [];
  let cursor = w.startMin;

  if (d.isFirst) {
    if (d.arrivalTime && d.arrivalAssumed) {
      timeline.push({ time: null, text: MEET_TBC_TEXT });
      warnings.push(`Planned for an arrival at ${d.arrivalTime}, the standard time: the real flight is entered when the client confirms.`);
    } else if (d.arrivalTime) {
      timeline.push({ time: d.arrivalTime, text: "Flight lands; meet the guest at the airport" });
      timeline.push({ time: toHhmm(toMinutes(d.arrivalTime) + AIRPORT_PROCESSING_MIN), text: `Leave the airport (${AIRPORT_PROCESSING_MIN} min for immigration and baggage)` });
    } else {
      timeline.push({ time: null, text: "Meet the guest at the airport (arrival time not entered)" });
    }
    if (d.arrivalTransferMin > 0) timeline.push({ time: null, text: `Transfer to ${d.locationName} (about ${toHours(d.arrivalTransferMin)})` });
  } else if (d.checkOutOf) {
    timeline.push({ time: toHhmm(DAY_START_MIN), text: `Check out of ${d.checkOutOf.name}${d.checkOutOf.time ? ` (by ${d.checkOutOf.time})` : ""}` });
  }

  if (d.move) {
    timeline.push({ time: toHhmm(cursor), text: `Drive from ${d.move.fromName} to ${d.locationName}: ${Math.round(d.move.km)} km, about ${toHours(d.move.minutes)}` });
    cursor += d.move.minutes;
  }

  let used = w.driveMin + w.lunchMin;
  let lunchPlaced = w.lunchMin === 0;
  for (const a of d.activities) {
    if (!lunchPlaced && cursor >= 12 * 60) {
      timeline.push({ time: toHhmm(cursor), text: "Lunch" });
      cursor += w.lunchMin;
      lunchPlaced = true;
    }
    const start = cursor;
    const end = cursor + a.minutes;
    const over = end > w.endMin;
    if (over) {
      notFitting.push(a.id);
      warnings.push(`${a.name} (${toHours(a.minutes)}) does not fit: the day's sightseeing ends at ${toHhmm(w.endMin)}.`);
    }
    const title = `${a.name} (about ${toHours(a.minutes)})`;
    timeline.push({
      time: toHhmm(start),
      text: `${title}${a.note ? `, ${a.note}` : ""}`,
      flag: over ? "late" : undefined,
      activity: { id: a.id, name: a.name },
      ...(a.details?.length ? { title, details: a.details.map((x) => ({ time: x.offsetMin === null ? null : toHhmm(start + x.offsetMin), text: x.text })) } : {}),
    });
    cursor = end;
    used += a.minutes;
  }
  if (!lunchPlaced) {
    timeline.push({ time: toHhmm(Math.max(cursor, 12 * 60)), text: "Lunch" });
  }

  if (d.checkInTo && !d.isLast) {
    const earliest = d.checkInTo.time ? toMinutes(d.checkInTo.time) : null;
    timeline.push({ time: earliest !== null ? toHhmm(Math.max(cursor, earliest)) : null, text: `Check in at ${d.checkInTo.name}${d.checkInTo.time ? ` (from ${d.checkInTo.time})` : ""}` });
    if (d.isFirst && d.arrivalTime && !d.arrivalAssumed && earliest !== null && w.startMin < earliest) {
      warnings.push(`The guest reaches ${d.checkInTo.name} before check-in time (${d.checkInTo.time}); ask for early check-in or plan sightseeing first.`);
    }
  }
  if (d.isLast) {
    if (d.departureTime && d.departureAssumed) {
      timeline.push({ time: null, text: AIRPORT_TBC_TEXT });
      warnings.push(`Planned for a departure at ${d.departureTime}, the standard time: the real flight is entered when the client confirms.`);
    } else if (d.departureTime) {
      const hours = AIRPORT_CHECKIN_BUFFER_MIN / 60;
      if (d.departureTransferMin > 0) {
        const leave = toMinutes(d.departureTime) - AIRPORT_CHECKIN_BUFFER_MIN - d.departureTransferMin;
        timeline.push({ time: toHhmm(leave), text: `Leave for the airport (about ${toHours(d.departureTransferMin)}; at the airport ${hours} hours before the flight)` });
      } else {
        // No road time to the airport is recorded: no "0 min", and no leaving time that would only be the arrival time.
        timeline.push({ time: null, text: `Leave for the airport, to be there ${hours} hours before the flight (by ${toHhmm(toMinutes(d.departureTime) - AIRPORT_CHECKIN_BUFFER_MIN)})` });
      }
      timeline.push({ time: d.departureTime, text: "Flight departs" });
    } else {
      timeline.push({ time: null, text: "Transfer to the airport (departure time not entered)" });
    }
  }

  if (w.availableMin === 0 && d.activities.length === 0 && (d.isFirst || d.isLast)) {
    warnings.push(d.isFirst ? "Nothing realistic fits on the arrival day with this flight time." : "Nothing realistic fits on the departure day with this flight time.");
  }
  const outside = d.outsideMeal ? `extra meal, ${d.outsideMeal}, outside the hotel` : "other meals outside the hotel";
  const mealNote =
    d.mealPlanName === null ? (d.outsideKm > 0 ? `${outside[0]!.toUpperCase()}${outside.slice(1)} (+${d.outsideKm} km)` : null) : d.outsideKm > 0 ? `${d.mealPlanName}; ${outside} (+${d.outsideKm} km)` : d.mealPlanName;

  return {
    date: d.date,
    dayNumber: d.dayNumber,
    title: d.isFirst ? `Arrival in ${d.locationName}` : d.isLast ? `Departure from ${d.locationName}` : d.move ? `${d.move.fromName} to ${d.locationName}` : d.locationName,
    location: d.locationName,
    timeline,
    mealPlanName: d.mealPlanName,
    mealNote,
    specials: d.specials ?? [],
    agentNote: d.agentNote?.trim() || null,
    vehicle: d.vehicle,
    guide: d.guide,
    totalKm: Math.round(((d.move?.km ?? 0) + (d.isFirst ? (d.arrivalKm ?? 0) : 0) + (d.isLast ? (d.departureKm ?? 0) : 0) + d.outsideKm + d.extraKm + (d.defaultKm ?? 0) + (d.cityTourKm ?? 0)) * 10) / 10,
    windowMinutes: w.availableMin,
    usedMinutes: used - w.driveMin - w.lunchMin,
    fits: notFitting.length === 0,
    notFitting,
    warnings,
  };
}

function toHours(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m} min`;
}
