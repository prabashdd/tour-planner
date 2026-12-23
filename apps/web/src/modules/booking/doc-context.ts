import { AIRPORT_TBC_TEXT, MEET_TBC_TEXT, type FlightDetails, type ItineraryDay, type PricedQuotation, type StayNote } from "@/modules/quotation";
import type { Plan } from "@/modules/quotation";
import { mapsLink, websiteLink } from "./doc-links";
import type { WrittenItinerary } from "./itinerary-prompt";
import { stripHotelTimes } from "./stay-text";

/**
 * Everything the booking documents say, gathered once from the frozen quotation, the reservation and master data (ADR 0013). It holds no prices:
 * a document is built from this and nothing else, so a price cannot leak into an Itinerary or a voucher. Pure: no database, no clock.
 */

export type Guest = { name: string; nationality: string; kind: "ADULT" | "KID" | "INFANT" };

/** What a hotel confirmation adds to the Reservation Voucher (ADR 0030, ADR 0034). */
export type HotelConfirmationDoc = { hotelContact: string; reference: string; managerName: string; confirmedOn: string; agreedRate: string; rateApprovedBy: string; remarks: string };

export type StayInfo = {
  position: number;
  destination: string;
  property: string;
  roomType: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  /** One label per room the party needs ("Room 1: 2 adults"). */
  rooms: string[];
  /** The meal plans over the stay ("Bed and Breakfast", or two when it changes). */
  mealPlan: string;
  dietary: string[];
  inclusions: string[];
  address: string | null;
  phone: string | null;
  website: string | null;
  checkInTime: string | null;
  checkOutTime: string | null;
  mapsLink: string;
  /** Who at the hotel confirmed the stay and which Manager took it (ADR 0030); null until recorded. */
  confirmation: HotelConfirmationDoc | null;
  /** One entry per night: the date and the meal basis that night ("HB"), for the Reservation Voucher's table (ADR 0034). */
  nightly: { date: string; basis: string }[];
  /** Rooms by kind over the stay, worked out from who sleeps in each ("1 adult" is a single). Zero everywhere when the quotation lists no rooms. */
  roomCounts: RoomCounts;
};

export type RoomCounts = { single: number; double: number; triple: number; family: number };

/** One planned activity of the trip: what a supplier of it needs to know (Phase 6). */
export type ActivityInfo = {
  id: string;
  name: string;
  kind: "ATTRACTION" | "PACKAGE" | "CITY_TOUR";
  date: string;
  dayNumber: number;
  /** The planned start, when the day's plan has one. */
  time: string | null;
  location: string;
  /** A city tour's own mini itinerary (ADR 0016), in order. */
  details: { time: string | null; text: string }[];
  tukTuk: boolean;
  mapsLink: string;
};

/** The pictures Head Office uploaded for the trip (ADR 0025), as JPEG bytes: by day number, and the vehicle's. They go on the Itinerary only. */
export type DocumentPictures = { days: Record<number, { data: Buffer; label: string }[]>; vehicle: { data: Buffer; label: string } | null };

export type DocumentSettings = {
  orderReferenceFormat: string;
  confirmDays: number;
  emergencyContacts: string[];
  /** The Serene addresses printed at the top of a Hotel Reservation Voucher. */
  voucherEmails: string[];
  /** "Label | numbers" rows printed at the foot of a Hotel Reservation Voucher. */
  voucherContacts: string[];
  /** What the hotel is told about a room for the guide or driver. */
  guideRoomPolicy: string[];
  notes: string[];
  tips: string[];
  /** The fixed pages of the Itinerary (ADR 0082), one entry per line of the Settings text: "Heading | text" rows for About Sri Lanka, plain lines for the rest. */
  about: string[];
  cancellation: string[];
  payment: string[];
  paymentModes: string[];
  dos: string[];
  donts: string[];
};

/** A stop of the route drawn on the Itinerary: where, and how many nights. Airports have none. */
export type RouteStop = { name: string; nights: number | null; lat: number; lng: number; kind: "AIRPORT" | "STAY" };

export type PlaceLink = { name: string; destination: string; mapsLink: string };

export type DocumentContext = {
  company: { name: string; address: string; phone: string; fax: string; email: string; website: string; footer: string; vatNo: string; tagline: string };
  /** What Head Office keeps in Settings for the documents (ADR 0034). */
  docs: DocumentSettings;
  /** The Manager or Head Office user who issued the documents, and when (Colombo time): the voucher's coordinator sign-off and "Printed" line. */
  printedBy: { name: string; phone: string } | null;
  printedAt: string;
  /** The reservation's confirmation date, as YYYY-MM-DD. */
  confirmedIso: string;
  /** What the price covers, in words, from the plan: for the Itinerary. */
  includes: string[];
  reference: string;
  clientName: string;
  lead: { name: string; email: string; phone: string };
  requests: string;
  guests: Guest[];
  party: string;
  startDate: string;
  endDate: string;
  nights: number | null;
  arrival: { flight: string; time: string | null };
  departure: { flight: string; time: string | null };
  days: ItineraryDay[];
  stays: StayInfo[];
  places: PlaceLink[];
  activities: ActivityInfo[];
  /** Uploaded pictures of the trip's places and vehicle (ADR 0025). */
  pictures: DocumentPictures;
  transport: { vehicleType: string | null; seats: number | null; registration: string | null; driverName: string | null; driverPhone: string | null; guide: string | null; totalKm: number } | null;
  confirmedOn: string;
  /** The issued written itinerary (ADR 0017): intro, a heading and story per day, closing. Null until a Manager issues one. */
  written: WrittenItinerary | null;
  /** The route for the map: the airport, each stay in order, the airport again. Only places with a known position. */
  route: RouteStop[];
};

export type RawInputs = {
  company: DocumentContext["company"];
  reference: string;
  plan: Plan;
  priced: PricedQuotation;
  /** The flights: entered at confirmation, else the plan's own (ADR 0035). */
  flights?: FlightDetails;
  startDate: string;
  endDate: string;
  reservation: { leadName: string; leadEmail: string; leadPhone: string; requests: string };
  guests: Guest[];
  vehicle: { registration: string; typeName: string; seats: number } | null;
  driver: { name: string; phone: string | null } | null;
  hotels: ReadonlyMap<number, { address: string | null; phone: string | null; website: string | null; checkInTime: string | null; checkOutTime: string | null }>;
  attractions: ReadonlyMap<number, { name: string; destination: string }>;
  pictures?: DocumentPictures;
  /** By stay position. */
  hotelConfirmations?: ReadonlyMap<number, StayInfo["confirmation"] & object>;
  confirmedOn: string;
  confirmedIso?: string;
  /** Positions of destinations by name, for the route map (ADR 0082). */
  coordinates?: ReadonlyMap<string, { lat: number; lng: number }>;
  docs?: DocumentSettings;
  printedBy?: { name: string; phone: string } | null;
  printedAt?: string;
  /** The issued written itinerary (ADR 0017): intro, a heading and story per day, closing. Null until a Manager issues one. */
  written: WrittenItinerary | null;
};

/** The settings' text areas hold one item per line: blank lines are dropped. */
export function lines(text: string): string[] {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}

/** "HB" for Half Board and so on; a plan the abbreviations do not cover is shown by its own name. */
export function basisCode(name: string): string {
  const n = name.toLowerCase();
  if (n.includes("all inclusive") || n.includes("all-inclusive")) return "AI";
  if (n.includes("full board")) return "FB";
  if (n.includes("half board")) return "HB";
  if (n.includes("bed") && n.includes("breakfast")) return "BB";
  if (n.includes("room only")) return "RO";
  return name;
}

/** Rooms by kind from the stay's room labels ("2 adults", "Room 2 (2 adults, 1 child (5))"): infants do not take a bed. */
export function roomCounts(labels: readonly string[]): RoomCounts {
  const out: RoomCounts = { single: 0, double: 0, triple: 0, family: 0 };
  for (const label of labels) {
    const adults = Number(/(\d+) adult/.exec(label)?.[1] ?? 0);
    const kids = Number(/(\d+) child/.exec(label)?.[1] ?? 0);
    const beds = adults + kids;
    if (beds <= 1) out.single++;
    else if (beds === 2) out.double++;
    else if (beds === 3) out.triple++;
    else out.family++;
  }
  return out;
}

/** The voucher's reference from the Settings pattern: {ref}, {n} (the hotel's number on the trip), {mm} and {yy} of the confirmation. */
export function orderReference(format: string, v: { ref: string; position: number; confirmedIso: string }): string {
  const [yyyy = "", mm = ""] = v.confirmedIso.split("-");
  return (format.trim() || "{ref}/H{n}").replaceAll("{ref}", v.ref).replaceAll("{n}", String(v.position + 1)).replaceAll("{mm}", mm).replaceAll("{yy}", yyyy.slice(2)).replaceAll("{yyyy}", yyyy);
}

function partyText(plan: Plan): string {
  const kids = plan.kidAges.length;
  return [`${plan.adults} adult${plan.adults === 1 ? "" : "s"}`, kids ? `${kids} child${kids === 1 ? "" : "ren"}` : "", plan.infants ? `${plan.infants} infant${plan.infants === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ");
}

/**
 * A day planned before the flight was known says "flight time to be confirmed" (ADR 0035). Once the flights are entered, the documents say the real thing:
 * the first day's meeting at the airport gets the landing time, the last day's transfer names the flight's time.
 */
export function withFlights(day: ItineraryDay, first: boolean, last: boolean, flights: FlightDetails): ItineraryDay {
  if (!(first || last)) return day;
  return {
    ...day,
    timeline: day.timeline.map((t) => {
      if (first && t.text === MEET_TBC_TEXT && flights.arrivalTime) return { ...t, time: flights.arrivalTime, text: "Flight lands; meet the guest at the airport" };
      if (last && t.text === AIRPORT_TBC_TEXT && flights.departureTime) return { ...t, text: `Transfer to the airport for the ${flights.departureTime} flight` };
      return t;
    }),
  };
}

/** What the planner needs and a client does not: timing warnings and the "may not fit" flags. */
export function clean(day: ItineraryDay): ItineraryDay {
  // The extra distance of a meal outside the hotel ("(+12 km)") is for pricing; the client's pages do not carry it.
  const mealNote = day.mealNote ? day.mealNote.replace(/\s*\(\+\d+(?:\.\d+)?\s*km\)/g, "") : day.mealNote;
  return { ...day, mealNote, timeline: day.timeline.map((t) => ({ ...stripHotelTimes({ time: t.time, text: t.text }), ...(t.details ? { title: t.title, details: t.details } : {}) })), notFitting: [], warnings: [], fits: true };
}

function mealPlanOver(days: readonly ItineraryDay[], stay: StayNote): string {
  const names = new Set<string>();
  for (const d of days) if (d.date >= stay.checkIn && d.date < stay.checkOut && d.mealPlanName) names.add(d.mealPlanName);
  return [...names].join(" and ");
}

const AIRPORT_STOP = { name: "Airport (BIA)", lat: 7.18, lng: 79.88 } as const;

/**
 * The route for the Itinerary's map: the airport, each stay in order (a destination in a row is one stop with its nights added), the airport again.
 * A stay whose destination has no position is left out; with no stay on the map there is no route at all.
 */
export function routeOf(stays: readonly { destination: string; nights: number }[], coordinates: ReadonlyMap<string, { lat: number; lng: number }> | undefined): RouteStop[] {
  const stops: RouteStop[] = [];
  for (const s of stays) {
    const at = coordinates?.get(s.destination);
    if (!at) continue;
    const last = stops[stops.length - 1];
    if (last && last.kind === "STAY" && last.name === s.destination) last.nights = (last.nights ?? 0) + s.nights;
    else stops.push({ name: s.destination, nights: s.nights, lat: at.lat, lng: at.lng, kind: "STAY" });
  }
  if (stops.length === 0) return [];
  return [{ ...AIRPORT_STOP, nights: null, kind: "AIRPORT" }, ...stops, { ...AIRPORT_STOP, nights: null, kind: "AIRPORT" }];
}

export function buildContext(raw: RawInputs): DocumentContext {
  const { plan, priced } = raw;
  const flights: FlightDetails = raw.flights ?? { arrivalFlight: plan.arrival.flight, arrivalTime: plan.arrival.time, departureFlight: plan.departure.flight, departureTime: plan.departure.time };
  const days = priced.itinerary.map(clean).map((d, i, all) => withFlights(d, i === 0, i === all.length - 1, flights));
  const stays: StayInfo[] = priced.stays.map((s) => {
    const planned = plan.stays.find((x) => x.position === s.position);
    const hotel = planned ? raw.hotels.get(planned.propertyId) : undefined;
    return {
      position: s.position,
      destination: s.destination,
      property: s.property,
      roomType: s.roomType,
      checkIn: s.checkIn,
      checkOut: s.checkOut,
      nights: s.nights,
      rooms: s.rooms.map((r) => r.label),
      mealPlan: mealPlanOver(days, s),
      nightly: days.filter((d) => d.date >= s.checkIn && d.date < s.checkOut).map((d) => ({ date: d.date, basis: d.mealPlanName ? basisCode(d.mealPlanName) : "" })),
      roomCounts: roomCounts(s.rooms.map((r) => r.label)),
      dietary: s.dietary,
      inclusions: s.inclusions,
      address: hotel?.address ?? null,
      phone: hotel?.phone ?? null,
      website: websiteLink(hotel?.website),
      checkInTime: hotel?.checkInTime ?? null,
      checkOutTime: hotel?.checkOutTime ?? null,
      mapsLink: mapsLink(s.property, s.destination),
      confirmation: raw.hotelConfirmations?.get(s.position) ?? null,
    };
  });

  const seen = new Set<number>();
  const places: PlaceLink[] = [];
  for (const a of plan.activities) {
    const place = a.attractionId ? raw.attractions.get(a.attractionId) : undefined;
    if (a.attractionId && place && !seen.has(a.attractionId)) {
      seen.add(a.attractionId);
      places.push({ name: place.name, destination: place.destination, mapsLink: mapsLink(place.name, place.destination) });
    }
  }

  const activities: ActivityInfo[] = [];
  for (const day of priced.itinerary) {
    for (const entry of day.timeline) {
      const planned = entry.activity ? plan.activities.find((a) => a.id === entry.activity!.id) : undefined;
      if (!entry.activity || !planned) continue;
      activities.push({
        id: planned.id,
        name: entry.activity.name,
        kind: planned.cityTourId ? "CITY_TOUR" : planned.packageId ? "PACKAGE" : "ATTRACTION",
        date: day.date,
        dayNumber: day.dayNumber,
        time: entry.time,
        location: day.location,
        details: (entry.details ?? []).map((x) => ({ time: x.time, text: x.text })),
        tukTuk: planned.tukTuk === "TUK_TUK",
        mapsLink: mapsLink(entry.activity.name, day.location),
      });
    }
  }

  const hasTransport = plan.tripType !== "ACCOMMODATION_ONLY";
  const guide = priced.summary.guideType;
  const vehicle = raw.vehicle?.typeName ?? priced.summary.vehicle;
  const mealPlans = [...new Set(stays.map((s) => s.mealPlan).filter(Boolean))];
  const includes = [
    priced.summary.nights ? `${priced.summary.nights} night${priced.summary.nights === 1 ? "" : "s"} of accommodation${mealPlans.length ? ` (${mealPlans.join(", ")})` : ""}` : "",
    ...(hasTransport && vehicle ? [`Private ${vehicle} with a driver for the whole trip`] : []),
    ...(guide && guide.trim().toLowerCase() !== "driver" ? [`Guide: ${guide}`] : []), // a plain driver is the "with a driver" line above
    places.length ? `Visits and entry fees: ${places.map((p) => p.name).join(", ")}` : "",
    ...[...new Set(stays.flatMap((s) => s.inclusions))].map((i) => `Hotel inclusion: ${i}`),
  ].filter(Boolean);
  return {
    company: raw.company,
    docs: raw.docs ?? { orderReferenceFormat: "{ref}/H{n}", confirmDays: 1, emergencyContacts: [], voucherEmails: [], voucherContacts: [], guideRoomPolicy: [], notes: [], tips: [], about: [], cancellation: [], payment: [], paymentModes: [], dos: [], donts: [] },
    printedBy: raw.printedBy ?? null,
    printedAt: raw.printedAt ?? raw.confirmedOn,
    confirmedIso: raw.confirmedIso ?? "",
    includes,
    reference: raw.reference,
    clientName: plan.clientName,
    lead: { name: raw.reservation.leadName, email: raw.reservation.leadEmail, phone: raw.reservation.leadPhone },
    requests: raw.reservation.requests,
    guests: raw.guests,
    party: partyText(plan),
    startDate: raw.startDate,
    endDate: raw.endDate,
    nights: priced.summary.nights,
    arrival: { flight: flights.arrivalFlight, time: flights.arrivalTime },
    departure: { flight: flights.departureFlight, time: flights.departureTime },
    days,
    stays,
    places,
    activities,
    pictures: raw.pictures ?? { days: {}, vehicle: null },
    transport: hasTransport
      ? {
          vehicleType: raw.vehicle?.typeName ?? priced.summary.vehicle,
          seats: raw.vehicle?.seats ?? priced.summary.seats,
          registration: raw.vehicle?.registration ?? null,
          driverName: raw.driver?.name ?? null,
          driverPhone: raw.driver?.phone ?? null,
          guide: priced.summary.guideType,
          totalKm: priced.summary.totalKm,
        }
      : null,
    confirmedOn: raw.confirmedOn,
    written: raw.written,
    route: routeOf(stays, raw.coordinates),
  };
}

export type DocumentKind = "ITINERARY" | "RESERVATION_VOUCHER" | "SERVICE_VOUCHER";
export type DocumentSpec = { kind: DocumentKind; subject: string; title: string };

/**
 * The documents a confirmed booking gets: the Itinerary, one Reservation Voucher for each hotel stay (ADR 0028), the driver's service voucher (when there
 * is transport), the guide's (when a guide is booked) and one service voucher per planned activity.
 */
export function documentSpecs(ctx: DocumentContext): DocumentSpec[] {
  const specs: DocumentSpec[] = [{ kind: "ITINERARY", subject: "", title: "Itinerary" }];
  for (const s of ctx.stays) specs.push({ kind: "RESERVATION_VOUCHER", subject: `stay:${s.position}`, title: `Reservation voucher: ${s.property}` });
  if (ctx.transport) specs.push({ kind: "SERVICE_VOUCHER", subject: "transport", title: "Service voucher: driver and vehicle" });
  if (ctx.transport?.guide) specs.push({ kind: "SERVICE_VOUCHER", subject: "guide", title: "Service voucher: guide" });
  for (const a of ctx.activities) specs.push({ kind: "SERVICE_VOUCHER", subject: `activity:${a.id}`, title: `Service voucher: ${a.name}` });
  return specs;
}
