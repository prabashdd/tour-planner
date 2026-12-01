"use server";

import { requireUser } from "@/modules/identity/server";
import { STATUS_LABEL, type ItineraryDay } from "@/modules/quotation";
import { getQuotation } from "@/modules/quotation/server";
import { isDomainError } from "@/modules/shared";

/** What the list's Quick view panel shows of a quotation: its itinerary and hotels, never a price. */
export type QuickView = {
  reference: string;
  clientName: string;
  statusLabel: string;
  startDate: string | null;
  endDate: string | null;
  guests: string;
  /** Show each city tour's own mini itinerary (a confirmed quotation, as on the quotation page). */
  details: boolean;
  days: ItineraryDay[];
  stays: { destination: string; property: string; checkIn: string; checkOut: string; nights: number }[];
};

/**
 * Quick view of a quotation from the list (no need to open the whole page). `getQuotation` decides who may see it, exactly as for the quotation page,
 * and gives an Agent no prices (ADR 0073); only the itinerary and the hotels are sent.
 */
export async function quickViewAction(id: number): Promise<{ ok: true; view: QuickView } | { ok: false; message: string }> {
  const user = await requireUser();
  if (!Number.isInteger(id) || id < 1) return { ok: false, message: "That quotation could not be found." };
  try {
    const q = await getQuotation(user, id);
    const kids = q.plan.kidAges.length;
    const guests = [`${q.plan.adults} adult${q.plan.adults === 1 ? "" : "s"}`, kids ? `${kids} child${kids === 1 ? "" : "ren"}` : "", q.plan.infants ? `${q.plan.infants} infant${q.plan.infants === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ");
    return {
      ok: true,
      view: {
        reference: q.reference,
        clientName: q.clientName,
        statusLabel: STATUS_LABEL[q.shownStatus],
        startDate: q.plan.startDate,
        endDate: q.plan.endDate,
        guests,
        details: ["CONFIRMED", "IN_PROGRESS", "COMPLETED"].includes(q.status),
        days: q.itinerary,
        stays: q.priced.stays.map((s) => ({ destination: s.destination, property: s.property, checkIn: s.checkIn, checkOut: s.checkOut, nights: s.nights })),
      },
    };
  } catch (error) {
    if (isDomainError(error)) return { ok: false, message: error.code === "not_found" || error.code === "forbidden" ? "That quotation could not be found." : error.message };
    throw error;
  }
}
