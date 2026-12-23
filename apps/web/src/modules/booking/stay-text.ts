/** Small wordings shared by the booking documents: how a stay's meals are written, and the hotel times the client's pages leave out. */

/** "Half Board. Dietary needs: Veg; Halal": the meal plan, then the dietary needs. The same wording on the voucher and the itinerary. */
export function mealPreference(stay: { mealPlan: string; dietary: readonly string[] }): string {
  return [stay.mealPlan, ...(stay.dietary.length ? [`Dietary needs: ${stay.dietary.join("; ")}`] : [])].filter(Boolean).join(". ");
}

/** "Check in at X (from 14:00)" and "Check out of X (by 11:00)" are the planner's; the client's pages say where, not at what hotel time. */
export function stripHotelTimes<T extends { time: string | null; text: string }>(entry: T): T {
  if (!/^Check (in at|out of) /.test(entry.text)) return entry;
  return { ...entry, time: null, text: entry.text.replace(/\s*\((?:from|by) \d{1,2}:\d{2}\)\s*$/, "") };
}
