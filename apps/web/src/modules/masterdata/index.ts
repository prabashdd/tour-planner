/**
 * masterdata - public API.
 *
 * Owns: destinations, hotels (rooms, contracts, rate periods, rates, supplements, child rules, inclusions),
 * vehicles, drivers, guides, attractions, restaurants, packages, promotions, distances, info articles,
 * and the Google Sheet rate sync. Phase 2.
 *
 * Designed from its consumers: quotation and booking ask questions (priceRoom, suggestProperties, vehicleFor,
 * distanceKm, availability...) rather than reading tables. See PLAN.md section 4.
 */
export const MODULE = "masterdata" as const;
