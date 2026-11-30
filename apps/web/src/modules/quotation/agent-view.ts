/**
 * What an Agent may see of a quotation's price (ADR 0073): the rate per person for a single, a double and a triple room, the entrance fees (with the 18% VAT in
 * them), and a price band for each hotel. Never the running cost, the hotel rates, the markup or the cost breakdown. Pure functions, safe in the browser.
 */
import { addPercent, type Cents } from "@/modules/shared";
import type { OccupancyRates, PricedQuotation } from "./engine/types";

export type { OccupancyRates };
export type Band = "$" | "$$" | "$$$";

export type EntranceFee = { label: string; detail?: string; quantity: number; unitCents: Cents; amountCents: Cents };

/** What the Agent is shown in place of the price: built on the server, so nothing else of the price reaches the page. */
export type AgentView = {
  /** Per person, markup and VAT in, null until the plan is complete (or the Manager has not priced it). */
  rates: OccupancyRates | null;
  /** False for a transport-only tour: there are no rooms, so there is one rate per person and not one for each room type. */
  roomBased: boolean;
  /** Each entrance fee with the 18% guest-entry VAT already in it (no separate tax line). */
  entranceFees: EntranceFee[];
  /** A price band for each chosen hotel, by position. */
  hotelBands: { position: number; band: Band | null }[];
};

/** The band of a hotel from what its room costs per room per night: up to `lowUsd` is $, up to `midUsd` is $$, above it $$$. */
export function hotelBand(centsPerRoomNight: Cents, lowUsd: number, midUsd: number): Band {
  const usd = centsPerRoomNight / 100;
  return usd <= lowUsd ? "$" : usd <= midUsd ? "$$" : "$$$";
}

/**
 * The rate per person for each room occupancy. The part of the price that does not depend on the rooms (transport, guide, activities, fees, VAT, less any
 * promotion the Manager applied) is shared by the paying guests; the hotels are priced for one person in a single, a double and a triple room, each with the
 * markup. `stays` holds, per hotel, the cost per person per occupancy.
 */
export function combineRates(input: { sharedSellCents: Cents; persons: number; markupPercent: number; stays: readonly OccupancyRates[] }): OccupancyRates {
  const persons = Math.max(1, input.persons);
  const shared = Math.round(input.sharedSellCents / persons);
  const rate = (pick: keyof OccupancyRates): Cents | null => {
    let total = shared;
    for (const st of input.stays) {
      const cost = st[pick];
      if (cost === null) return null;
      total += addPercent(cost, input.markupPercent);
    }
    return total;
  };
  return { single: rate("single"), double: rate("double"), triple: rate("triple") };
}

/** The part of a priced plan that does not depend on the rooms: every line except the accommodation, plus the tax, less the discount. */
export function sharedSell(priced: Pick<PricedQuotation, "lines" | "taxCents" | "discountCents">): Cents {
  const lines = priced.lines.filter((l) => l.section !== "ACCOMMODATION").reduce((s, l) => s + l.sellCents, 0);
  return lines + priced.taxCents - priced.discountCents;
}

/** The activities and entrance fees of a quotation, each with the VAT on a guest entry fee added (so the Agent sees one price and no tax line). */
export function entranceFeesOf(priced: Pick<PricedQuotation, "lines" | "taxPercent">): EntranceFee[] {
  return priced.lines
    .filter((l) => l.section === "ACTIVITIES")
    .map((l) => {
      const amount = l.taxable ? addPercent(l.sellCents, priced.taxPercent) : l.sellCents;
      return { label: l.label, ...(l.detail ? { detail: l.detail } : {}), quantity: l.quantity, unitCents: l.quantity ? Math.round(amount / l.quantity) : amount, amountCents: amount };
    });
}

/**
 * The price band of each chosen hotel, from its accommodation cost per room per night (before markup).
 */
export function hotelBandsOf(priced: Pick<PricedQuotation, "lines" | "stays">, lowUsd: number, midUsd: number): { position: number; band: Band | null }[] {
  return priced.stays.map((s) => {
    const cost = priced.lines.filter((l) => l.section === "ACCOMMODATION" && l.key.startsWith(`stay-${s.position}-`)).reduce((t, l) => t + l.costCents, 0);
    const roomNights = Math.max(1, s.rooms.length) * Math.max(1, s.nights);
    return { position: s.position, band: cost > 0 ? hotelBand(Math.round(cost / roomNights), lowUsd, midUsd) : null };
  });
}

/** ADR 0073: an Agent shares or prints the itinerary only once the Manager has confirmed the tour, and not before. */
export const AGENT_SHARE_STATUSES: readonly string[] = ["CONFIRMED", "IN_PROGRESS", "COMPLETED"];
