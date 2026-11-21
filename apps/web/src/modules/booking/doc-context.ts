import type { ItineraryDay, PricedQuotation, StayNote } from "@/modules/quotation";
import type { Plan } from "@/modules/quotation";
import { mapsLink, websiteLink } from "./doc-links";

/**
 * Everything the booking documents say, gathered once from the frozen quotation, the reservation and master data (ADR 0013). It holds no prices:
 * a document is built from this and nothing else, so a price cannot leak into an Itinerary or a voucher. Pure: no database, no clock.
 */

export type Guest = { name: string; nationality: string; kind: "ADULT" | "KID" | "INFANT" };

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
};

export type PlaceLink = { name: string; destination: string; mapsLink: string };

export type DocumentContext = {
  company: { name: string; address: string; phone: string; email: string; website: string; footer: string };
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
  transport: { vehicleType: string | null; seats: number | null; registration: string | null; driverName: string | null; driverPhone: string | null; guide: string | null; totalKm: number } | null;
  confirmedOn: string;
};

export type RawInputs = {
  company: DocumentContext["company"];
  reference: string;
  plan: Plan;
  priced: PricedQuotation;
  startDate: string;
  endDate: string;
  reservation: { leadName: string; leadEmail: string; leadPhone: string; requests: string };
  guests: Guest[];
  vehicle: { registration: string; typeName: string; seats: number } | null;
  driver: { name: string; phone: string | null } | null;
  hotels: ReadonlyMap<number, { address: string | null; phone: string | null; website: string | null; checkInTime: string | null; checkOutTime: string | null }>;
  attractions: ReadonlyMap<number, { name: string; destination: string }>;
  confirmedOn: string;
};

function partyText(plan: Plan): string {
  const kids = plan.kidAges.length;
  return [`${plan.adults} adult${plan.adults === 1 ? "" : "s"}`, kids ? `${kids} child${kids === 1 ? "" : "ren"}` : "", plan.infants ? `${plan.infants} infant${plan.infants === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ");
}

/** What the planner needs and a client does not: timing warnings and the "may not fit" flags. */
function clean(day: ItineraryDay): ItineraryDay {
  return { ...day, timeline: day.timeline.map((t) => ({ time: t.time, text: t.text })), notFitting: [], warnings: [], fits: true };
}

function mealPlanOver(days: readonly ItineraryDay[], stay: StayNote): string {
  const names = new Set<string>();
  for (const d of days) if (d.date >= stay.checkIn && d.date < stay.checkOut && d.mealPlanName) names.add(d.mealPlanName);
  return [...names].join(" and ");
}

export function buildContext(raw: RawInputs): DocumentContext {
  const { plan, priced } = raw;
  const days = priced.itinerary.map(clean);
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
      dietary: s.dietary,
      inclusions: s.inclusions,
      address: hotel?.address ?? null,
      phone: hotel?.phone ?? null,
      website: websiteLink(hotel?.website),
      checkInTime: hotel?.checkInTime ?? null,
      checkOutTime: hotel?.checkOutTime ?? null,
      mapsLink: mapsLink(s.property, s.destination),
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

  const hasTransport = plan.tripType !== "ACCOMMODATION_ONLY";
  return {
    company: raw.company,
    reference: raw.reference,
    clientName: plan.clientName,
    lead: { name: raw.reservation.leadName, email: raw.reservation.leadEmail, phone: raw.reservation.leadPhone },
    requests: raw.reservation.requests,
    guests: raw.guests,
    party: partyText(plan),
    startDate: raw.startDate,
    endDate: raw.endDate,
    nights: priced.summary.nights,
    arrival: { flight: plan.arrival.flight, time: plan.arrival.time },
    departure: { flight: plan.departure.flight, time: plan.departure.time },
    days,
    stays,
    places,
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
  };
}

export type DocumentKind = "ITINERARY" | "RESERVATION_VOUCHER" | "SERVICE_VOUCHER";
export type DocumentSpec = { kind: DocumentKind; subject: string; title: string };

/** The documents a confirmed booking gets: the Itinerary, the Reservation Voucher, the driver's voucher (when there is transport) and one voucher per hotel stay. */
export function documentSpecs(ctx: DocumentContext): DocumentSpec[] {
  const specs: DocumentSpec[] = [
    { kind: "ITINERARY", subject: "", title: "Itinerary" },
    { kind: "RESERVATION_VOUCHER", subject: "", title: "Reservation voucher" },
  ];
  if (ctx.transport) specs.push({ kind: "SERVICE_VOUCHER", subject: "transport", title: "Service voucher: driver and vehicle" });
  for (const s of ctx.stays) specs.push({ kind: "SERVICE_VOUCHER", subject: `stay:${s.position}`, title: `Service voucher: ${s.property}` });
  return specs;
}
