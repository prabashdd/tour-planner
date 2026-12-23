/**
 * masterdata - public API (safe in server and client code).
 *
 * Owns: destinations, hotels (rooms, rate periods, rates, supplements, child rules, inclusions),
 * vehicles, drivers, guides, attractions, restaurants, packages, promotions, distances, info articles,
 * and the Google Sheet rate sync.
 *
 * Designed from its consumers: quotation and booking ask questions (priceRoom, suggestProperties, vehicleFor,
 * distanceKm...) rather than reading tables. See PLAN.md section 4. The functions are in `server.ts`.
 */
export const MODULE = "masterdata" as const;
export type { RateFamily, Source } from "./schema";
export { RATE_FAMILIES } from "./schema";
export { websiteLink } from "./website";
export { hotelEmails, parseEmailList } from "./hotel-emails";
export { RESTAURANT_CATEGORIES, type RestaurantCategory } from "./restaurant-categories";
export { SPECIAL_EVENTS, SPECIAL_EVENT_CODES, SPECIAL_EVENT_NAME, SPECIAL_REQUEST_MIN_GUESTS, eventVenues } from "./special-events";
export type { SpecialEventCode, SpecialVenue } from "./special-events";
