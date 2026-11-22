# ADR 0015: City tours become their own module, with child, group and season rules

Status: accepted (2026-11-22). Supersedes the data placement of ADR 0014 (the idea of a city tour is unchanged). The product owner sent the "City Tour" sheet of the stop-wise price sheet (17 tours, 106 stops) and asked for "a separate module to manage city tours" with every setting we can think of.

## Context

ADR 0014 put city tours in masterdata. The new sheet needs more than that module modelled: a child fee next to the adult fee, a group charge (a jeep or a boat for each group of 6), a tour that is offered in two destinations ("Yala and Kataragama", "Dambulla and Sigiriya"), a Tuk Tuk fare where the entrance is paid by the guest at the site, and blank fees that mean something (SAARC blank = the Foreign fee).

## Decision

- **A module of its own**, `citytour`, with its own Postgres schema (`citytour.city_tour`, `city_tour_destination`, `city_tour_stop`), its own permission (`citytours_manage_access`: Managers and Head Office) and its own screen, **Administration > City tours** (`/admin/city-tours`). It depends on `shared`, `settings` and `masterdata` only; `quotation` depends on it. Destinations are masterdata ids with no foreign key across modules; the module reads names and the "city tour available" flag through masterdata's public functions (`getDestinationInfo`, `markCityTourAvailable`). Migration 0014 moves the existing rows (ids kept, so quotations still point at the same tours and stops), 0015 drops the old tables.
- **Tour settings:** main destination and any number of other destinations it is also offered in, name, duration, description, a **note for the Agent**, the **months it runs** (empty = all year), order in lists, on offer or not.
- **Stop settings:** name; **Always** or **Only on request** (the Agent ticks it); **ticked by default** (an on-request stop the Agent may untick); the **adult and child fee for each nationality class** (Foreign, SAARC, Local); a **group charge** and its **guests per group**; **VAT included**; **what the fee pays for** (entrance, Tuk Tuk fare, activity); **entrance paid by the guest at the site** (listed on the itinerary, not charged); the **months the stop can be visited**; a note.
- **What a blank fee means** (the owner's answers, held as rules in **Settings > City tours** so Head Office can change them): a blank SAARC fee is the Foreign fee; a blank Local fee is free ("most local rates are FOC"); a blank child fee is the adult fee. An entered 0 is free (a child fee of 0 stays free). With a rule off, the guest cannot be priced for that stop and the quotation names it; nothing is guessed. A stop that is free for Foreign guests is free for everyone whose own fee is blank. Other settings: group size (6), whether children count toward a group (yes; infants never), whether the fees of a new stop include VAT (yes), the default tour length, and a switch that stops suggesting tours to Agents.
- **Charging** (`citytour/rules.ts`, pure and tested without a database): each stop the Agent ticked, in season, that costs something is its own quotation line. Adults and children each get a line when their fees differ. A group charge is billed once for every full or part group of guests: 7 guests make 2 groups, on top of the per-guest entrance. A Tuk Tuk fare is charged and the entrance paid at the site is said on the itinerary. A stop out of season, or a tour that does not run that month, is an error naming it; the tour is not suggested on such a day. The group line is a new quotation line kind, `GROUP`.
- **Step 6** shows each stop with the price for this guest's class in words, the Agent's note, the season, and a tick box for every on-request stop (charged stops first, free ones after). A tour offered in two destinations is suggested in either, once.
- **The destination keeps its "a city tour is available" flag** (the owner's request); creating a tour, or adding a destination to it, sets the flag, and Head Office can turn it off on the destination form.

## Data entered with this change

The City Tour sheet is in the development database: 17 tours, 107 stops, plus the Colombo City Tour. Every stop is **on request** (owner: "make all on request, where the agent can select the stops"), all fees include VAT, SAARC and Local are blank (the rules above apply), "Minneriya or Kaudulla safari" is two stops with the same rates, five stops filed under the wrong tour were moved (Koneswaram to Trincomalee, Nallur Kovil to Jaffna, Gal Vihara to Polonnaruwa, Kalutara Bodhiya to Kalutara, Sigiriya Rock Fortress to Dambulla & Sigiriya), "Hiriketiya" was added as a destination, durations use the top of the sheet's range ("Full day" = 8 h), and the two "(Tuk Tuk)" stops are Tuk Tuk fares with the entrance paid at the site. Fourteen demo attractions for the same sites were switched off (two stay on because a draft uses them).

## Trade-offs

- A seed script for a fresh environment is not written yet; the owner has more data to send first. The converted sheet is in `.scratch/city-tours.json` (git-ignored) until then.
- A tour in several destinations is listed under its main destination in the Head Office screen and in itineraries.
- Season months are calendar months only (no dates), and a stop's closing days are not modelled.
- A Tuk Tuk fare on a stop is per guest (as the sheet gives it), not per Tuk Tuk.
- A child's age band is the system's (2 to 11 are children, under 2 infants); a stop has no age limit of its own.
