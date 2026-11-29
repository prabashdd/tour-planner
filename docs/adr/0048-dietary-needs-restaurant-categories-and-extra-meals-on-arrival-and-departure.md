# ADR 0048: Four dietary needs, restaurant categories, and extra meals on the arrival and departure day

Status: accepted and built (2026-11-30). The product owner asked for these changes to the tour planner, common to every planner user.

## Decision

- **Dietary needs offered are Veg, Non-Veg, Jain Veg and Halal**, in that order. The old list (Vegetarian, Vegan, Jain, Halal, Gluten-free, Dairy-free, Nut-free, Kosher) was copied from the old system. Vegetarian is renamed Veg and Jain is renamed Jain Veg, so the hotels and quotations that point to them keep working. Non-Veg is new. Vegan, Gluten-free, Dairy-free, Nut-free and Kosher are switched off (`dietary_category.active = false`), not deleted: hotels hold cover data for them and old quotations name them.
- **Non-Veg is served by every hotel and restaurant** (`dietary_category.standard = true`). It is never recorded per hotel, never a reason to leave a hotel or restaurant out of the list, and the hotel and restaurant forms do not list it. The other three are recorded per hotel and per restaurant as before.
- **A hotel or restaurant's earlier cover for a need that is no longer offered stays** when the hotel or restaurant is saved again; only the offered needs are replaced. The legacy import renames the two old names, so a repeat run does not bring "Vegetarian" back.
- **A restaurant has a category**: Sri Lankan, Indian, Chinese, Middle-East or Italian (one per restaurant, optional until Head Office sets it). It is on the Restaurants page, and the Extra Meals step lets the Agent narrow a day's restaurants by category before choosing.
- **Extra meals on every day.** On every day's card, the arrival day and the departure day (the last date, which has no night) included, the **Extra Meals box is on top**. Ticking it offers **Breakfast, Lunch and Dinner, one or more**, then the restaurant list. Each meal ticked has its own restaurant list, so Breakfast, Lunch and Dinner can be at different restaurants. Any meal ticked adds the extra distance (12 km, Settings) to that day's transport, once per day however many meals, whatever the hotel's meal plan, and shows on the itinerary and the quotation as an Extra Mileage line. The departure day has no hotel meal plan, a dietary count and a restaurant like any other day, and opens once the last destination's hotel is chosen. The old separate "dinner outside" box of a Bed and Breakfast night is now the Dinner meal (an older quotation that had it ticked shows Dinner ticked).
- **The Extra Meals step no longer shows the hotel's meal plan.** The plan is chosen with the hotel on the Accommodation step (ADR 0045) and still travels with the form, so the boxes a night has (Extra Meals on Half Board and Bed and Breakfast days, dinner on Bed and Breakfast) are unchanged.
- **The Accommodation step has a Save and continue button** to the Extra Meals step. The hotels were already saved as they were chosen; the step had no way forward except the step bar.

## Trade-offs

- A switched-off need cannot be chosen on a new quotation, but a quotation that already holds one still asks for hotels that serve it, and says so if none does. Saving the Extra Meals step of such a quotation drops the old need from the days it lists.
- One category per restaurant. A place that is both Indian and Chinese is the category Head Office thinks fits best.
- The existing restaurants have no category until Head Office sets one (listed in `docs/go-live.md`).
