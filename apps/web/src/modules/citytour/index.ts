/** citytour - public API safe in server and client code: the shapes and the pure charging rules (ADR 0015). */
export { CHARGE_KIND_LABELS, cityTourCharges, DEFAULT_CHARGE_RULES, groupSizeOf, inSeason, MONTH_NAMES, monthsLabel, resolveFees, STOP_KIND_LABELS } from "./rules";
export type { ChargeKind, ChargeLine, ChargeRules, CityTourCharges, CityTourRef, CityTourStop, FeeClassKey, FeePair, Guests, StopKind } from "./rules";
export { copyablePrompt, draftPrompt, parseDraft } from "./drafting";
export type { DraftRequest, TourDraft } from "./drafting";
export { standardStopText, stopMinutes, tourBody } from "./itinerary";
export type { BodyLine, TextOverrides } from "./itinerary";
