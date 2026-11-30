# Go-live checklist

Kept up to date as the build goes on. The live view of the demo data is **Master data > Demo data** in the portal (`/admin/master-data/demo-data`).

## 0. Pending in every live environment (tick off per environment)

- [ ] **Apply migrations 0026 to 0054** with `npm run db:migrate` (**0054 keeps the Agent company a Manager chose for a quotation (ADR 0068)**, **0053 adds the attraction field "Never asks Tuk Tuk or walk" and marks the city tours and tuk-tuk rides (ADR 0066)**, **0052 adds eight Indian restaurants taken from public listings; the office checks them (ADR 0067)**, **0051 adds the activity Colombo Ride by Tuk-Tuk at US$ 25 per person (ADR 0066)**, **0050 adds the address and telephone of a technical visit venue and 13 venues from the office's shopping list (ADR 0064)**, **0049 adds the technical visits of a booking, recorded by Transport (ADR 0063)**, **0048 adds the technical visit categories and places (ADR 0062); the places are added only where their destinations exist, so apply it after the destinations are loaded, or add the places on Master data > Technical visits**, **0047 adds the hotel field "Offers conferences and gala dinners"; tick it on each real hotel that does, then add its prices on the hotel's page (ADR 0061)**, **0046 keeps the guest details the Agent gives when confirming (ADR 0059)**, **0045 gives each vehicle type an expressway category for the toll calculator: 14 seats and more start in Category 2, the rest in Category 1; check each type on Vehicles and drivers (ADR 0056)**, **0044 adds the distance of each city tour and switches off the Pinnawala and Ramboda excursions**, **0043 adds the guide costs and the hotel field "offers accommodation for the guide or driver"**, **0042 adds the default distances (Garage to Colombo 10 km, Colombo to BIA 35 km and back)**, **0041 adds the arrival day charges**, **0040 adds the Special Requests lists and rates**, **0039 limits the dietary needs to Veg, Non-Veg, Jain Veg and Halal and gives restaurants a category**, **0034 adds the Apartment hotel category**, **0035 to 0038 the expressways, their vehicle categories and the 770 tolls**, **0032 renames the airport to "BIA (Bandaranaike International Airport)"**, **0033 two-step sign-in**, 0026 AGENT_CONFIRMED status, 0027 hotel confirmations, 0028 drops manager assignment and team policy, 0029 credit notes and the hotel order's rate, approver and remarks, 0030 flight details at the Agent's confirmation, **0031 the Reservation, Transport and Accounts roles and their permissions**). Done in the local development database only.
- [ ] **Idle sign-out (ADR 0060):** the setting is now "Sign out after inactivity" in minutes (15 by default; it replaces the old hours setting, whose stored value is ignored). Check the value in Settings > Sign-in and access in UAT and production.
- [ ] **Costing sheet is off (ADR 0057):** leave `COSTING_SHEET_ENABLED` unset in UAT and production until its figures agree with the Step By Step planner. Check no quotation is priced on the sheet (`pricing_basis = 'SHEET'`).
- [ ] **Two-step sign-in (ADR 0044):** make sure `SETTINGS_ENCRYPTION_KEY` is set in the environment (the authenticator secrets are encrypted under it; without it nobody can set the app up). Every user, Head Office included, is asked to set up an authenticator app at their next sign-in, so tell them first. Keep **two admin (Head Office) accounts**: only an admin can reset anyone's authenticator (everyone else asks an admin), so each admin resets the other, and the operator can reset either with `npm run admin:reset-2fa -- <username>`. Never put `TWO_FACTOR_REQUIRED_USERS` in UAT or production (it is only for a local machine).
- [ ] **Hotel category and stars (ADR 0045):** the planner filters hotels by category (Hotel, Villa, Apartment, Boutique Hotel, Bungalow) and, for Hotel, by one or several star categories. Enter the **type and the star rating of every hotel that has confirmed rates** (Master data > Hotels); about 1,290 imported hotels have no type and 1,235 no stars. Tell Agents the meal plan is now chosen with each hotel and the old Meals step is Extra Meals (12 km).
- [ ] **Restaurant categories and dietary needs (ADR 0048):** give every restaurant a category (Sri Lankan, Indian, Chinese, Middle-East or Italian) under Master data > Restaurants, so Agents can narrow the restaurants of a day by cuisine. Hotels and restaurants keep their cover for Veg, Jain Veg and Halal; check that those three are recorded for the hotels Agents use, because Non-Veg is assumed everywhere.
- [ ] **Special Requests rates (ADR 0049):** groups of 11 or more can ask for a Full or Half Day Conference or a Gala Dinner. Enter the price (US dollars, per person or once for the event) of each package and add-on for **every hotel and restaurant that hosts them** under Master data > Special requests. Without a price the quotation shows "no rate" and cannot be completed. Check the starting lists of what each event includes and its add-ons. The demo rates (flagged DEMO) are invented and go with the other demo data.
- [ ] **Colombo Ride by Tuk-Tuk (ADR 0066):** migration 0051 adds the activity in Colombo at US$ 25 per person. Check the price, the ride's duration and whether a guide entry fee applies.
- [ ] **Technical visits list (ADR 0065):** no migration. Transport ticks the visits on a booking (Technical visits card) and saves, then "Open the list as a PDF" makes the paper shopping-list grid under the company letterhead. Check once that the company name and document footer in Settings read well on it.
- [ ] **Arrival day charges (ADR 0050):** set the default US-dollar price of Airport Parking, Airport Entrance, Paging Board (all three mandatory: on every quotation with transport), Welcome Garland, Flower Bouquet and Dancing Group (on request) under Master data > Arrival charges. Until the three mandatory charges have a price every new quotation carries a warning, and it cannot be approved. The migration leaves all six unpriced. A Manager can change any amount on a quotation.
- [ ] **Guide costs (ADR 0052):** the scheme (Driver Rs 2,000, Chauffeur Guide Rs 2,500, Driver + National Guide: guide Rs 7,000 and Rs 5,000 a night, driver Rs 2,000 a night) is loaded; check the amounts under Master data > Guides > Guide Costs. Tick **Offers accommodation for the guide or driver** on every hotel that gives the guide or driver a room (Master data > Hotels); until then every hotel is charged the guide room.
- [ ] **Expressway tolls (ADR 0046):** the 770 tolls were read from highwaybus.lk, not the Road Development Authority. Before anything quotes from them, check them against the current gazette and correct any that differ (Master data > Expressways); the system does not track which have been checked.
- [ ] **Create the Reservation, Transport and Accounts users** (Admin > Users) and tell the Manager that the **hotel vouchers are no longer made when the tour is confirmed**: Reservation makes them afterwards (ADR 0040). Until a Reservation user exists, Head Office makes them. On bookings already Confirmed, the hotel vouchers already exist.
- [ ] **Notifications for the office roles (ADR 0041):** no migration. Check that the email provider is set up in the environment (the Resend key, ADR 0011) and that each Reservation, Transport and Accounts user has a real email address: the bell works without email, but the email is what reaches them away from the portal. Until a role has a user, Head Office is told instead.
- [ ] **Settings to enter** (Head Office): VAT registration number, fax, accounts office address and email, the six bank fields and the credit note prefix, the hotel reference pattern and confirm-after days, and the Itinerary's emergency contacts, important notes and tips (see section 4).
- [ ] Check the **standard arrival and departure times** (Settings > Quotations, 12:00 and 18:00 to start): they plan the first and last day while a flight is not known (ADR 0035). Tell Agents the flights are now asked for when they confirm.
- [ ] Set `BLOB_READ_WRITE_TOKEN` (uploaded pictures, ADR 0025).
- [ ] Documents issued before the changes: click "Issue documents again" on each live booking to get the new vouchers.
- [ ] Update the FRS text for the changed flow (sections 2.4, FR-2.5, FR-5.4, FR-10, FR-11, FR-12; ADRs 0026 to 0040, including the three office roles and who sees the prices).

## 1. Demo data to replace, then remove

Everything flagged `source = DEMO` is invented so quotations can be tried. It is hidden from quotations by Settings > System > "Show demo data", and must be **replaced with real data and then deleted** before go-live.
Counts on 2026-11-22 (dev database):

| What | Demo records | Real data comes from |
|---|---|---|
| Attraction entrance fees and jeep rates | 416 rates over 100 attractions (the same $25 / $8 / $2, guide $5 set on 82 of 98 active ones) | Head Office, per attraction (Master data > Attractions); the business's fee list |
| Tuk Tuk fares | 2 | Head Office, per Tuk Tuk location |
| Miscellaneous cost rates | 8 (6 cost types) | Head Office (Master data > Rates) |
| Default per-km rate | 1 | Head Office, per vehicle type and season |
| Site-tour packages and prices | 2 packages, 2 prices | The business's full package list (FRS 6.4) |
| Promotions | 2 | The business's promotions catalogue |
| Hotels and their room rates | 10 hotels, 540 room rates | The rate Google Sheet (rate sync) |
| Restaurants | 12 | The business's restaurant list |
| Nationalities and fee class | 12 | The full nationality list with fee classes |

Rule: when a real rate is saved for an item, the demo rate for the same item must be ended or deleted, so a quotation never prices from both.
The removal itself (a one-off script that deletes the DEMO rows once the real data is in, and refuses to run while an active quotation depends on one) is **not written yet**: write it at go-live.

Replaced so far: the Colombo City Tour (2026-11-22): entered as a city tour (ADR 0014) with the business's stops and Foreign fees. Its old demo attraction "Colombo City Tour" is still active because one draft uses it; switch it off when nothing does.

## 2. Real data still to collect

- **City tours** (ADR 0015, Administration > City tours): 18 tours are in the development database from the owner's sheets. The itinerary wording of the stops (what the guests read, minutes at each stop, each tour's opening and closing lines) is **empty**: Head Office drafts it with the Draft with AI button (or the ChatGPT prompt), reads it and saves. A **seed script** for a fresh environment is to be written once the owner has sent all the data (the converted City Tour sheet is in `.scratch/city-tours.json`, git-ignored). Still to confirm with the owner: Koneswaram Temple's "$1" sits in the group-rate column of the sheet (entered as a group charge), SAARC fees where they differ from Foreign (the Colombo tour's stops), the months for Whale Watching and other seasonal stops, and the SAARC child fee where only an adult fee is given (it is the adult fee).
- The business's sample documents arrived on 2026-11-24 and are in the vouchers (ADR 0034). Still to collect: the real bank details, accounts office contact, emergency contacts, and the standard notes and tips wording.
- Current insurance and licence dates for the fleet (the imported ones have expired, so every vehicle needs a Manager to accept a clash).
- The Reports the business wants (Phase 7).

## 3. Environment and accounts

- Email: `RESEND_API_KEY` and `EMAIL_FROM_ADDRESS` per environment; verify the sending domain (SPF, DKIM, DMARC).
- `SETTINGS_ENCRYPTION_KEY`, `CRON_SECRET`, `DATABASE_URL` per environment.
- OpenAI (ADR 0016): `OPENAI_API_KEY` or Settings > AI drafting. A restricted key from its own OpenAI project, only Model capabilities set to Request, with a spending limit on the project. The model name is a setting.
- Google: the Places and Routes keys (Settings > Google services), the Sheet service account for the rate sync.
- Vercel and GitHub set-up (see `docs/hosting-plan.md`); first admin user (`npm run admin:create`).
- Settings > City tours: the rules for a blank SAARC, Local or child fee and the group size (starting values are the owner's answers).
- Crons in `apps/web/vercel.json`: rate sync, notifications (every five minutes), bookings (daily).

## 4. Known gaps

- **Status flow and who does what (ADR 0027):** apply migration 0026 (the new `AGENT_CONFIRMED` status) in every environment. Quotations already `FINALIZED` before the change now read "H/O confirmed" and wait for their Agent to confirm; ones already `CONVERTED` or later are unaffected. The FRS text (sections 2.4, FR-10, FR-11, FR-12) still describes the old flow and needs updating.
- **Review pool, hotel vouchers, hotel confirmations, no teams (ADR 0028 to 0031):** apply migrations 0027 (hotel confirmations) and 0028 (drops `quotation.team_policy` and `identity.users.manager_id`: the Manager assignment and per-Manager review rule are gone). In Settings, enter the **VAT registration number** (Company): it is printed on every hotel Reservation Voucher. Documents issued before the change keep their old layout until re-issued.
- **Documents from the current paperwork (ADR 0034):** apply migration 0029 (credit notes; the agreed rate, approver and remarks on a hotel's confirmation). In Settings enter the **Fax**, **Accounts office address and email** (Company), the **bank details** and credit note prefix (Invoices), and in **Documents** the hotel reference pattern, the days after which a hotel booking counts as confirmed, the emergency contacts, the important notes and the tips printed on the Itinerary.
- **File storage for uploaded pictures (ADR 0025):** create a Vercel Blob store per environment and set `BLOB_READ_WRITE_TOKEN`; without it, picture uploads (and the pictures on the Itinerary and client link) do not work in UAT or production.
- **Running cost:** `docs/Serene-Travels-Full-Cost-Breakdown.xlsx` (hosting, email, domain at LKR 5,000 a year, ChatGPT itineraries, Google Routes and Places). Expected case about $182 a month, of which Google Place Photos is about $116 (after ADR 0019: places are found once, the Photos button asks Google only when pressed). Before go-live: set a Places budget alert and daily quota in the Google Cloud console, and check which SKU the photo requests are billed under in the billing report. Enable the Places API (New) and Routes API on each environment's Google Cloud project: until the APIs were enabled the development key returned no photos at all.
- Changing a confirmed booking and re-costing it (FR-12.6); invoice and document re-issue exist, the amendment screen does not.
- Real hotel availability: only this system's own bookings are compared.
- Photos of attractions for the documents (hotels have no photos, ADR 0022), and a printed QR code on the Itinerary PDF (the QR code is on the client link card only, since a PDF is fixed and a link can be switched off).
- The stored "review needed" flag is not refreshed after a Manager adds extra km (a label only).
