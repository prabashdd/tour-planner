# ADR 0067: Indian restaurants

Status: accepted and built (2026-11-30). The product owner asked for some Indian restaurants to be added. Until now every restaurant in the app was a DEMO entry.

## Decision

- **Eight real restaurants, category Indian, added by migration 0052:** Colombo: Indian Summer, Shanmugas, The Mango Tree. Kandy: Nagalingam's Bhavan, Sri Krishna Dosai, Vishnu Vihar Vegetarian Hotel. Nuwara Eliya: Grand Indian, Indian Summer. They are kept as source MANUAL, so the DEMO switch does not hide them.
- **Chosen from public travel and review listings, not from the office.** Names were taken where several listings agree; the office must check them before go-live (are they still open, are they the ones its guests are taken to), and add the rest of its own list on Master data > Restaurants.
- **Dietary tags only where the listings say so:** Veg for the pure vegetarian places, Veg and Jain Veg for Nagalingam's Bhavan (no onion or garlic), Veg and Non-Veg for Indian Summer. The Mango Tree and Grand Indian are left untagged, and no restaurant is tagged Halal, because the listings do not say. Closed days are not entered.
- Added only where the destination exists and only once, so a fresh test database still migrates and a second run adds nothing.

## Trade-offs

- The restaurant record holds a name, destination, category, dietary tags and closed days only, so no address or phone is kept for them.
- Ella, Sigiriya, Dambulla, Galle and Negombo have no Indian restaurant here: the listings named none with confidence.
- Guests with a dietary need that is not standard are offered only the restaurants tagged for it, so an untagged restaurant (The Mango Tree, Grand Indian) drops out for them until the office tags it.
