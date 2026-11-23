import { eq } from "drizzle-orm";
import { getDb } from "@/modules/shared/server";
import type { ItineraryDay } from "./engine/itinerary";
import type { PricedQuotation } from "./engine/types";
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
  hotels: { /** The hotel in master data, for its photos; absent on older snapshots. */ propertyId: number | null; destination: string; property: string; roomType: string; checkIn: string; checkOut: string; nights: number }[];
};

/** Quotations that have been Finalized and not cancelled: a Draft is still being changed and a cancelled one is no longer on offer. */
/** The itinerary wording of city tours (ADR 0016) is for confirmed bookings only. */
const CONFIRMED = new Set(["CONFIRMED", "IN_PROGRESS", "COMPLETED"]);

const SHAREABLE = new Set(["FINALIZED", "CONVERTED", "CONFIRMED", "IN_PROGRESS", "COMPLETED"]);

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
      timeline: d.timeline.map((t) => ({ time: t.time, text: t.text, ...(t.details && CONFIRMED.has(row.status) ? { title: t.title, details: t.details } : {}) })),
      notFitting: [],
      warnings: [],
      fits: true,
    })),
    hotels: priced.stays.map((s) => ({ propertyId: plan.stays.find((x) => x.position === s.position)?.propertyId ?? null, destination: s.destination, property: s.property, roomType: s.roomType, checkIn: s.checkIn, checkOut: s.checkOut, nights: s.nights })),
  };
}
