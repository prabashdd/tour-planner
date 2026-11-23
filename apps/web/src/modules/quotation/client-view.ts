import { eq } from "drizzle-orm";
import { destinationNames } from "@/modules/masterdata/server";
import { getDb } from "@/modules/shared/server";
import type { ItineraryDay } from "./engine/itinerary";
import type { PricedQuotation } from "./engine/types";
import { pictureSubjects, type PictureSubjects } from "./picture-subjects";
import { planSchema } from "./plan";
import { quotation } from "./schema";

/** What a client sees of their trip (FR-14.1): the day-by-day plan and where they stay. No prices, no costs, no internal notes or warnings. */
export type ClientItinerary = {
  reference: string;
  clientName: string;
  status: string;
  startDate: string | null;
  endDate: string | null;
  nights: number | null;
  guests: string;
  days: ItineraryDay[];
  hotels: { destination: string; property: string; roomType: string; checkIn: string; checkOut: string; nights: number }[];
  /** What the trip has pictures for (ADR 0025); the booking module looks them up. */
  pictureSubjects: PictureSubjects;
};

/** Quotations that have been Finalized and not cancelled: a Draft is still being changed and a cancelled one is no longer on offer. */
/** The itinerary wording of city tours (ADR 0016) is for confirmed bookings only. */
const CONFIRMED = new Set(["CONFIRMED", "IN_PROGRESS", "COMPLETED"]);

const SHAREABLE = new Set(["FINALIZED", "AGENT_CONFIRMED", "CONVERTED", "CONFIRMED", "IN_PROGRESS", "COMPLETED"]);

export const isShareable = (status: string): boolean => SHAREABLE.has(status);

/**
 * The client's read-only itinerary. There is no actor: whoever holds the booking module's link token asks, and that module has checked the token.
 * Returns null unless the quotation is Finalized (or later) and not cancelled.
 */
export async function getItineraryForClient(quotationId: number): Promise<ClientItinerary | null> {
  const [row] = await getDb().select().from(quotation).where(eq(quotation.id, quotationId)).limit(1);
  if (!row || !isShareable(row.status) || !row.priced) return null;
  const plan = planSchema.parse(row.plan);
  const priced = row.priced as PricedQuotation;
  const kids = plan.kidAges.length;
  const guests = [`${plan.adults} adult${plan.adults === 1 ? "" : "s"}`, kids ? `${kids} child${kids === 1 ? "" : "ren"}` : "", plan.infants ? `${plan.infants} infant${plan.infants === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ");
  return {
    reference: row.reference,
    clientName: plan.clientName,
    status: row.status,
    startDate: row.startDate,
    endDate: row.endDate,
    nights: row.nights,
    guests,
    days: priced.itinerary.map((d) => ({
      ...d,
      // what only the planner needs: timing warnings and the "may not fit" flags
      timeline: d.timeline.map((t) => ({ time: t.time, text: t.text, ...(t.activity ? { activity: t.activity } : {}), ...(t.details && CONFIRMED.has(row.status) ? { title: t.title, details: t.details } : {}) })),
      notFitting: [],
      warnings: [],
      fits: true,
    })),
    pictureSubjects: pictureSubjects(plan, await destinationNames(plan.destinations.map((d) => d.destinationId)), priced.summary.vehicle),
    hotels: priced.stays.map((s) => ({ destination: s.destination, property: s.property, roomType: s.roomType, checkIn: s.checkIn, checkOut: s.checkOut, nights: s.nights })),
  };
}
