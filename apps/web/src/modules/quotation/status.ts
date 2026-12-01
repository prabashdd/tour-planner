/** Quotation statuses as people see them. Pure and safe in client code. */
import type { QuotationStatus } from "./schema";

export const STATUS_LABEL: Record<QuotationStatus | "EXPIRED", string> = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted for review",
  FINALIZED: "H/O confirmed",
  AGENT_CONFIRMED: "Agent confirmed",
  CONVERTED: "Converted to reservation",
  CONFIRMED: "Confirmed",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  EXPIRED: "Expired",
};

/** A trip that starts within this many days (and is not yet under way) is "leaving soon": the dashboards' tile and the list's filter use the same number. */
export const LEAVING_SOON_DAYS = 7;

/** A Finalized quotation past its validity date reads as Expired (FRS section 2.4); nothing else changes with time. */
export function effectiveStatus(status: QuotationStatus, validUntil: string | null, today: string): QuotationStatus {
  return status === "FINALIZED" && validUntil !== null && validUntil < today ? "EXPIRED" : status;
}

/** Which badge colour set a status uses (status-badge.tsx). */
export function badgeFor(status: QuotationStatus): "draft" | "review" | "finalized" | "confirmed" | "progress" | "completed" | "cancelled" {
  switch (status) {
    case "DRAFT":
      return "draft";
    case "SUBMITTED":
      return "review";
    case "FINALIZED":
    case "AGENT_CONFIRMED":
    case "CONVERTED":
      return "finalized";
    case "CONFIRMED":
      return "confirmed";
    case "IN_PROGRESS":
      return "progress";
    case "COMPLETED":
      return "completed";
    case "CANCELLED":
    case "EXPIRED":
      return "cancelled";
  }
}

/** The wizard steps, in order (FR-8.6: a draft can be saved at any of them). */
export const STEPS = [
  { n: 1, slug: "trip", label: "Trip", hint: "Guests, dates and flights" },
  { n: 2, slug: "destinations", label: "Destinations", hint: "Where and how many nights" },
  { n: 3, slug: "stay", label: "Accommodation", hint: "Hotels, rooms and inclusions" },
  { n: 4, slug: "meals", label: "Extras & Specials", hint: "Meals, diets, arrival charges, group events" },
  { n: 5, slug: "activities", label: "Activities", hint: "Sightseeing and entry fees" },
  { n: 6, slug: "transport", label: "Transport & guide", hint: "Vehicle, guide, distances and expenses" },
  { n: 7, slug: "review", label: "Review & price", hint: "Itinerary, quotation and sending" },
] as const;
export type StepNumber = (typeof STEPS)[number]["n"];

export function stepFromSlug(slug: string): StepNumber | null {
  return STEPS.find((s) => s.slug === slug)?.n ?? null;
}

/** Steps a trip type does not use (FR-3.1, FR-5.1). */
export function stepApplies(step: StepNumber, tripType: string): boolean {
  if (tripType === "TRANSPORT_ONLY") return step !== 3 && step !== 4;
  if (tripType === "ACCOMMODATION_ONLY") return step !== 6;
  return true;
}
