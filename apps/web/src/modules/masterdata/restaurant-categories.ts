/** The cuisine categories a restaurant can have (ADR 0048). */
export const RESTAURANT_CATEGORIES = ["Sri Lankan", "Indian", "Chinese", "Middle-East", "Italian"] as const;
export type RestaurantCategory = (typeof RESTAURANT_CATEGORIES)[number];
