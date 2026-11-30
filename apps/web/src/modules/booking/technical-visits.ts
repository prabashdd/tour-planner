/**
 * Technical visits on a booking (ADR 0063): which places fit each day of the trip, from the places Head Office keeps (Master data > Technical visits) and the
 * hotel stays of the quotation. Pure, so the rule is tested without a database.
 *
 * A place on the route of a drive (an "en route" place) fits the day of that drive, in either direction; a place "in" a destination fits the days the group
 * spends there. The airport is the same side of the country as Colombo, so a drive from or to it counts as a drive from or to Colombo. En-route places are
 * most often visited, so they start ticked; the others start unticked.
 *
 * Every day of the trip is listed, with the places that fit it first ("options") and every other place Head Office keeps after them ("others"), so Transport
 * sees the whole list before ticking and can put any place on any day (ADR 0065).
 */

export type VisitPlace = {
  id: number;
  name: string;
  categoryCode: string;
  location: string;
  address: string;
  phone: string;
  routeKind: "EN_ROUTE" | "IN_CITY";
  fromName: string;
  toName: string | null;
  done: string;
  active: boolean;
  categoryActive: boolean;
};

/** A hotel stay of the quotation: where the group sleeps, from the night they arrive to the day they check out. */
export type VisitStay = { destination: string; checkIn: string; checkOut: string };

export type VisitOption = { placeId: number; name: string; category: string; location: string; address: string; phone: string; done: string; enRoute: boolean };
export type VisitDay = {
  date: string;
  /** "Colombo to Kandy", when the group drives between destinations that day. */
  drive: string | null;
  /** Where the group spends the day, when it does not leave. */
  city: string | null;
  /** The places that fit the day. */
  options: VisitOption[];
  /** Every other place in use: not on the day's route, but Transport may still tick it. */
  others: VisitOption[];
};

const AIRPORT = "the airport";
/** The airport is on the Colombo side: a drive between it and a destination is taken as a drive between Colombo and that destination. */
const ROUTE_NAME_OF_AIRPORT = "Colombo";
const key = (name: string) => name.trim().toLowerCase();

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The drives between destinations, by the day they are made: from the airport to the first stay, between stays, and from the last stay to the airport. */
export function driveDays(stays: readonly VisitStay[]): Map<string, { from: string; to: string }> {
  const drives = new Map<string, { from: string; to: string }>();
  stays.forEach((s, i) => {
    const from = i === 0 ? AIRPORT : stays[i - 1]!.destination;
    if (key(from) !== key(s.destination)) drives.set(s.checkIn, { from, to: s.destination });
  });
  const last = stays[stays.length - 1];
  if (last) drives.set(last.checkOut, { from: last.destination, to: AIRPORT });
  return drives;
}

const routeEnd = (name: string) => (name === AIRPORT ? ROUTE_NAME_OF_AIRPORT : name);

export function visitDays(input: { startDate: string; endDate: string; stays: readonly VisitStay[]; places: readonly VisitPlace[] }): VisitDay[] {
  const drives = driveDays(input.stays);
  const usable = input.places.filter((p) => p.active && p.categoryActive);
  const days: VisitDay[] = [];
  for (let date = input.startDate; date <= input.endDate; date = addDays(date, 1)) {
    const drive = drives.get(date) ?? null;
    const stay = input.stays.find((s) => s.checkIn <= date && date < s.checkOut) ?? null;
    const city = stay && !drive ? stay.destination : null;
    const options: VisitOption[] = [];
    const others: VisitOption[] = [];
    for (const p of usable) {
      const enRoute = p.routeKind === "EN_ROUTE";
      let fits = false;
      if (enRoute && drive && p.toName) {
        const [a, b] = [key(routeEnd(drive.from)), key(routeEnd(drive.to))];
        const [x, y] = [key(p.fromName), key(p.toName)];
        fits = (a === x && b === y) || (a === y && b === x);
      } else if (!enRoute && (city ?? stay?.destination) && key(p.fromName) === key((city ?? stay?.destination)!)) {
        fits = true;
      }
      (fits ? options : others).push({ placeId: p.id, name: p.name, category: p.categoryCode, location: p.location, address: p.address, phone: p.phone, done: p.done, enRoute });
    }
    options.sort((a, b) => Number(b.enRoute) - Number(a.enRoute) || a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
    others.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
    days.push({ date, drive: drive ? `${drive.from === AIRPORT ? "Airport" : drive.from} to ${drive.to === AIRPORT ? "the airport" : drive.to}` : null, city, options, others });
  }
  return days;
}

/** A place offered on a day, and whether it is ticked. */
export type VisitChoice = VisitOption & { selected: boolean };

/** Every place in use, once, by category: the whole list Transport looks through before ticking (ADR 0065). */
export function catalogueOf(days: readonly VisitDay[]): VisitOption[] {
  const first = days[0];
  if (!first) return [];
  return [...first.options, ...first.others].sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}

/** What is ticked when Transport has not saved yet: every place on the route of a drive (they are visited most of the time), nothing else. */
export function defaultPicks(days: readonly VisitDay[]): { date: string; placeId: number }[] {
  return days.flatMap((d) => d.options.filter((o) => o.enRoute).map((o) => ({ date: d.date, placeId: o.placeId })));
}

/** One line of the technical visits list the driver takes along: a place, and the day it is visited. */
export type VisitRow = { date: string; category: string; name: string; location: string; address: string; phone: string };

/**
 * The places ticked, for the printed list (ADR 0065): by category, then by day, then by name, which is how the paper shopping list is laid out. A place visited on
 * two days is two lines.
 */
export function chosenVisits(days: readonly { date: string; options: readonly VisitChoice[]; others: readonly VisitChoice[] }[]): VisitRow[] {
  const rows = days.flatMap((d) => [...d.options, ...d.others].filter((o) => o.selected).map((o) => ({ date: d.date, category: o.category, name: o.name, location: o.location, address: o.address, phone: o.phone })));
  return rows.sort((a, b) => a.category.localeCompare(b.category) || a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}
