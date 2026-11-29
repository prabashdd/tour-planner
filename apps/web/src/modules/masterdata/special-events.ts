/** The special requests a group of 11 or more can add to a quotation, and where each can be held (ADR 0049). Pure data, safe in client code. */
export const SPECIAL_EVENTS = [
  { code: "FULL_DAY_CONFERENCE", name: "Full Day Conference", venues: ["HOTEL"] },
  { code: "HALF_DAY_CONFERENCE", name: "Half Day Conference", venues: ["HOTEL"] },
  { code: "GALA_DINNER", name: "Gala Dinner", venues: ["HOTEL", "RESTAURANT"] },
] as const;

export type SpecialEventCode = (typeof SPECIAL_EVENTS)[number]["code"];
export type SpecialVenue = "HOTEL" | "RESTAURANT";
export const SPECIAL_EVENT_CODES = SPECIAL_EVENTS.map((e) => e.code) as [SpecialEventCode, ...SpecialEventCode[]];
export const SPECIAL_EVENT_NAME: Record<SpecialEventCode, string> = Object.fromEntries(SPECIAL_EVENTS.map((e) => [e.code, e.name])) as Record<SpecialEventCode, string>;
export const eventVenues = (code: SpecialEventCode): readonly SpecialVenue[] => SPECIAL_EVENTS.find((e) => e.code === code)!.venues;

/** Special Requests are for groups above 10 guests. */
export const SPECIAL_REQUEST_MIN_GUESTS = 11;
