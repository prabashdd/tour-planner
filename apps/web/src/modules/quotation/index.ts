/**
 * quotation - public API (isomorphic: types, labels and rules safe in server and client code).
 *
 * Owns: plans and quotations (draft at any step), the pure pricing engine, the Manager review workflow,
 * Manager-added miscellaneous costs, applied promotions. Everything that touches the database is in ./server.
 * My Packages (reusable templates, FR-15) arrives with the booking phase.
 */
export const MODULE = "quotation" as const;
export { costingSheetEnabled } from "./feature";
export { checkGuestDetails, guestDetailsSchema, travellerKinds } from "./guests";
export type { GuestDetails } from "./guests";

export {
  GUIDE_TYPES,
  GUIDE_TYPE_LABEL,
  TRANSPORT_COST_KINDS,
  TRANSPORT_COST_KINDS_OFFERED,
  EXTRA_MEAL_LABEL,
  TRANSPORT_COST_LABEL,
  TRIP_TYPES,
  TRIP_TYPE_LABEL,
  addDaysIso,
  daysBetween,
  emptyPlan,
  guestCount,
  isIsoDate,
  planSchema,
  segmentOnDate,
  segmentsOf,
  tripDates,
  tripNights,
  weekday,
} from "./plan";
export type { ExtraMeal, GuideType, Plan, Segment, TransportCostKind, TripType } from "./plan";
export { effectiveFlights, flightProblems } from "./flights";
export type { FlightDetails, FlightInput } from "./flights";
export { LEAVING_SOON_DAYS, STATUS_LABEL, STEPS, badgeFor, effectiveStatus, stepApplies, stepFromSlug } from "./status";
export type { StepNumber } from "./status";
export { STATUSES } from "./schema";
export type { QuotationStatus } from "./schema";
export { SECTION_LABEL } from "./engine/types";
export type { AppliedDiscount, CostLine, Issue, PricedLine, PricedQuotation, Section, StayNote, Totals } from "./engine/types";
export type { ItineraryDay, TimelineEntry } from "./engine/itinerary";
export { AIRPORT_TBC_TEXT, MEET_TBC_TEXT } from "./engine/itinerary";
export { CHAUFFEUR_GUIDE_LIMIT, DEFAULT_MEAL_PLAN, MIN_TRIP_NIGHTS, outsideMealKm, resolveTransport, reviewDecision, seatsNeeded } from "./engine/rules";
export { NO_TRANSPORT_ID, computeSheet, sheetIssues, sheetLines, splitCents, toCents } from "./engine/sheet-engine";
export type { SheetColumn, SheetIssue, SheetOptions, SheetParty, SheetPricing, SheetResult } from "./engine/sheet-engine";
export { BIG_VEHICLE_SEATS, OVERRIDABLE, OVERRIDE_LABEL, SHEET_LIMITS, dayRowSchema, emptyDay, emptySheet, entranceLineSchema, newVehicleId, sheetSchema, sheetVehicleSchema, usesFor } from "./sheet";
export type { DayRow, EntranceLine, HotelChoice, Overridable, Sheet, SheetDefaults, SheetVehicle } from "./sheet";
export { payingGuests } from "./sheet-pricing";
export { AGENT_SHARE_STATUSES, hotelBand } from "./agent-view";
export type { AgentView, Band, EntranceFee, OccupancyRates } from "./agent-view";
