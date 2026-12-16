/**
 * Every configurable business rule that Head Office may change without a release (FRS NFR-1), declared once.
 * The admin screen is generated from this list; other modules read values by key with getSetting().
 *
 * Secrets: the Google service account and the master key stay in environment variables. Third-party API keys Head Office
 * manages (type "secret") are settings too, but write-only and stored encrypted (ADR 0010); the environment variable named in
 * `env` is only a fallback for them.
 * Money is held as integer US cents (type "money_usd"). Seasons and per-property rules are master data, not settings.
 */

export type SettingType =
  | "text"
  | "textarea"
  | "email"
  | "phone"
  | "url"
  | "integer"
  | "decimal"
  | "percent"
  | "money_usd"
  | "boolean"
  | "select"
  /** A write-only API key: stored encrypted, never shown again, never audited by value (see secrets.ts). */
  | "secret";

export type SettingGroupId = "company" | "pricing" | "quotation" | "invoice" | "documents" | "ratesync" | "citytours" | "ai" | "google" | "notifications" | "email" | "access" | "system";

export type SettingDefinition = {
  readonly key: string;
  readonly group: SettingGroupId;
  readonly label: string;
  readonly help?: string;
  readonly type: SettingType;
  /** Used until Head Office saves a value. Strings for text-like types, numbers for numeric types, cents for money. */
  readonly default: string | number | boolean;
  /** Text-like: an empty value is allowed only when required is false. */
  readonly required?: boolean;
  readonly min?: number;
  readonly max?: number;
  readonly maxLength?: number;
  readonly unit?: string;
  /** For a secret: the environment variable used when nothing is saved here. */
  readonly env?: string;
  readonly options?: readonly { readonly value: string; readonly label: string }[];
};

/** `adminOnly` groups are for the Head Office administrator role itself, even if another role is later given settings access. */
export const SETTING_GROUPS: readonly { id: SettingGroupId; label: string; description: string; adminOnly?: boolean }[] = [
  { id: "company", label: "Company profile", description: "Shown on vouchers, invoices and emails (FR-12.4)." },
  { id: "pricing", label: "Pricing", description: "Rates and rules the quotation engine applies (FR-4.7, FR-5.5, FR-7.3, FR-9.1, FR-10)." },
  { id: "quotation", label: "Quotations", description: "What every quotation states (FR-9.4)." },
  { id: "invoice", label: "Invoices", description: "Invoice and credit note numbering, the exchange rate line and the bank details printed on them (FR-12.4)." },
  { id: "documents", label: "Documents", description: "What the hotel Reservation Vouchers and the Itinerary say besides the booking itself (ADR 0034)." },
  { id: "citytours", label: "City tours", description: "Rules for pricing a city tour's stops (ADR 0015). Each tour and stop has its own settings on the City tours screen." },
  { id: "ai", label: "AI drafting", description: "Drafts the wording of city tour itineraries with OpenAI (ChatGPT). Head Office reads and approves every draft before it is saved. Only tour and stop names are sent, never guest or booking details. The key is write-only and stored encrypted. Administrators only.", adminOnly: true },
  { id: "ratesync", label: "Rate sync", description: "Reading hotel rates from the Google Sheet. The service account key is an environment variable, not set here." },
  { id: "google", label: "Google services", description: "Photos of attractions, and live road distances. Each has a switch and its own API key; the key is write-only and stored encrypted. Administrators only." , adminOnly: true },
  { id: "notifications", label: "Notifications", description: "Email sender details and switches (FR-13)." },
  { id: "email", label: "Email service", description: "The Resend key and the address emails are sent from (ADR 0072). The key is write-only and stored encrypted. Administrators only.", adminOnly: true },
  { id: "access", label: "Sign-in and access", description: "Registration and session rules." },
  { id: "system", label: "System", description: "Switches for the whole system." },
];

export const SETTING_DEFINITIONS = [
  // ---- Company profile
  { key: "company.name", group: "company", label: "Company name", type: "text", default: "Serene Travels (Pvt) Ltd", required: true, maxLength: 120 },
  { key: "company.address", group: "company", label: "Address", type: "textarea", default: "", maxLength: 400 },
  { key: "company.phone", group: "company", label: "Phone", type: "phone", default: "" },
  { key: "company.email", group: "company", label: "Contact email", type: "email", default: "" },
  { key: "company.website", group: "company", label: "Website", type: "url", default: "" },
  { key: "company.fax", group: "company", label: "Fax", type: "phone", default: "", help: "Printed in the letterhead of the hotel Reservation Vouchers." },
  { key: "company.accounts_address", group: "company", label: "Accounts office address", type: "textarea", default: "", maxLength: 400, help: "Printed on invoices and credit notes. Leave empty to use the address above." },
  { key: "company.accounts_email", group: "company", label: "Accounts email", type: "email", default: "", help: "Printed on invoices and credit notes. Leave empty to use the contact email above." },
  { key: "company.vat_registration_no", group: "company", label: "VAT registration number", type: "text", default: "", maxLength: 40, help: "Printed on the hotel Reservation Vouchers, so that a hotel's invoice carries it." },
  { key: "company.tagline", group: "company", label: "Tagline", type: "text", default: "Serenity in Every Journey", maxLength: 80, help: "Printed under the company name on the cover of the Itinerary. Empty prints nothing." },
  { key: "company.document_footer", group: "company", label: "Voucher and invoice footer", type: "textarea", default: "", maxLength: 600, help: "A short line printed at the bottom of every PDF." },

  // ---- Pricing
  { key: "pricing.usd_to_lkr", group: "pricing", label: "Exchange rate", type: "decimal", default: 333, required: true, min: 1, max: 100000, unit: "LKR per USD", help: "Some rates (vehicle and per-km, Tuk Tuk fares, guide accommodation) are held in rupees and converted to US dollars with this rate (FR-9.2). The rate in force when a quotation is Finalized is stored on it. Replace the starting value with today's rate." },
  { key: "pricing.guest_entry_tax_percent", group: "pricing", label: "Tax on guest entry fees", type: "percent", default: 18, required: true, min: 0, max: 100, unit: "%", help: "Applies to guest entry fees only, not to the guide's own fee (FR-7.3, FR-7.4)." },
  { key: "pricing.outside_meal_extra_km", group: "pricing", label: "Extra distance for Extra Meals (meals bought outside the hotel)", type: "integer", default: 12, required: true, min: 0, max: 200, unit: "km", help: "Added to the day's tour distance for Half Board or Bed & Breakfast days where the Extra Meals box is ticked (FR-4.7, FR-4.8). 12 km to start." },
  { key: "pricing.outside_meal_rate_per_km_lkr", group: "pricing", label: "Rate for that extra distance", type: "decimal", default: 0, required: true, min: 0, max: 100000, unit: "LKR per km", help: "FR-5.5. Not supplied by the business yet: until it is entered, the extra distance is costed at zero and flagged." },
  { key: "pricing.default_markup_percent", group: "pricing", label: "Default markup on a new quotation", type: "percent", default: 10, required: true, min: 0, max: 500, unit: "%", help: "The markup for an Agent company with none of its own (Master data > Agent markup), and the starting markup of a Manager's own quotation (ADR 0073). Agents never see or set a markup." },
  { key: "pricing.hotel_band_low_usd", group: "pricing", label: "Hotel price band $: up to", type: "integer", default: 100, required: true, min: 1, max: 100000, unit: "US$ per room per night", help: "Agents do not see hotel rates (ADR 0073); they see a band instead. A hotel whose cheapest room costs up to this much per room per night is shown as $." },
  { key: "pricing.hotel_band_mid_usd", group: "pricing", label: "Hotel price band $$: up to", type: "integer", default: 200, required: true, min: 1, max: 100000, unit: "US$ per room per night", help: "Above the $ limit and up to this much per room per night is $$; above it is $$$. Must be higher than the $ limit." },

  // ---- The Managers' costing sheet (starting values for a new sheet; every one can be changed on the sheet itself)
  { key: "costing.vat_transport_percent", group: "pricing", label: "Costing sheet: VAT on transport", type: "percent", default: 18, required: true, min: 0, max: 100, unit: "%", help: "Added to the transport cost per person (the sheet's 18%)." },
  { key: "costing.vat_markup_percent", group: "pricing", label: "Costing sheet: VAT on markup", type: "percent", default: 18, required: true, min: 0, max: 100, unit: "%", help: "Added to the markup (the sheet's 18%)." },
  { key: "costing.guide_rate_lkr", group: "pricing", label: "Costing sheet: chauffeur guide per day", type: "decimal", default: 2000, required: true, min: 0, max: 1000000, unit: "LKR per day", help: "Taken from the Excel sheet. To confirm with the business." },
  { key: "costing.driver_bata_lkr", group: "pricing", label: "Costing sheet: driver bata per day", type: "decimal", default: 2000, required: true, min: 0, max: 1000000, unit: "LKR per day", help: "Taken from the Excel sheet. To confirm with the business." },
  { key: "costing.assistant_bata_lkr", group: "pricing", label: "Costing sheet: assistant bata per day", type: "decimal", default: 2000, required: true, min: 0, max: 1000000, unit: "LKR per day", help: "Taken from the Excel sheet. To confirm with the business." },
  { key: "costing.day_rate_lkr", group: "pricing", label: "Costing sheet: big-vehicle day rate", type: "decimal", default: 4500, required: true, min: 0, max: 1000000, unit: "LKR per day", help: "An unlabelled row of the Excel sheet that big coaches carry (the cost of the day, multiplied by the trip days). To confirm with the business." },
  { key: "costing.vehicle_misc_lkr", group: "pricing", label: "Costing sheet: miscellaneous per vehicle", type: "decimal", default: 2500, required: true, min: 0, max: 1000000, unit: "LKR", help: "Taken from the Excel sheet. To confirm with the business." },

  // ---- Quotations
  { key: "quotation.validity_days", group: "quotation", label: "Quotation validity", type: "integer", default: 14, required: true, min: 1, max: 365, unit: "days", help: "Printed on the quotation (FR-9.4). A starting figure to confirm with the business." },
  { key: "quotation.max_km_per_day", group: "quotation", label: "Maximum driving distance in one day", type: "integer", default: 420, required: true, min: 50, max: 2000, unit: "km", help: "A hard cap on one day's distance: the transfer or move, any airport transfer, the extra distance for meals outside the hotel and any extra distance added by the Manager. A day over it is an error the Agent must fix (add a night, choose a nearer stop) before the quotation can be sent." },
  { key: "quotation.assumed_arrival_time", group: "quotation", label: "Planning: assumed arrival time", type: "text", default: "12:00", required: true, maxLength: 5, help: "A time like 12:00. Used to plan the first day while the flight is not known yet (ADR 0035). It is never printed: the Agent enters the real flight when the client confirms." },
  { key: "quotation.assumed_departure_time", group: "quotation", label: "Planning: assumed departure time", type: "text", default: "18:00", required: true, maxLength: 5, help: "A time like 18:00. Used to plan the last day while the flight is not known yet. Never printed." },
  { key: "quotation.payment_terms", group: "quotation", label: "Payment terms", type: "textarea", default: "", maxLength: 1000, help: "Printed on the quotation (FR-9.4). The system does not take payment." },

  // ---- Invoices
  { key: "invoice.number_prefix", group: "invoice", label: "Invoice number prefix", type: "text", default: "INV", required: true, maxLength: 10 },
  { key: "invoice.number_digits", group: "invoice", label: "Digits in the running number", type: "integer", default: 5, required: true, min: 3, max: 10 },
  { key: "invoice.number_includes_year", group: "invoice", label: "Include the year and restart each year", type: "boolean", default: true },
  { key: "invoice.credit_note_prefix", group: "invoice", label: "Credit note number prefix", type: "text", default: "CN", required: true, maxLength: 10, help: "Credit notes use the same digits and year rule as invoices, with their own running number." },
  { key: "invoice.show_lkr", group: "invoice", label: "Show the total in rupees as well", type: "boolean", default: true, help: "Prints the exchange rate the quotation was priced at and the total in rupees under the US dollar total." },
  { key: "invoice.bank_beneficiary", group: "invoice", label: "Bank: beneficiary", type: "text", default: "", maxLength: 120, help: "The bank details are printed on invoices. Leave them all empty to print none." },
  { key: "invoice.bank_account_type", group: "invoice", label: "Bank: account type", type: "text", default: "", maxLength: 60 },
  { key: "invoice.bank_name", group: "invoice", label: "Bank: name", type: "text", default: "", maxLength: 120 },
  { key: "invoice.bank_account_no", group: "invoice", label: "Bank: account number", type: "text", default: "", maxLength: 40 },
  { key: "invoice.bank_branch", group: "invoice", label: "Bank: branch address", type: "textarea", default: "", maxLength: 300 },
  { key: "invoice.bank_swift", group: "invoice", label: "Bank: SWIFT code", type: "text", default: "", maxLength: 20 },

  // ---- Documents
  { key: "documents.hotel_order_reference_format", group: "documents", label: "Hotel Reservation Voucher reference", type: "text", default: "{ref}/H{n}", required: true, maxLength: 60, help: "{ref} is the quotation reference, {n} the hotel's number on the trip (1, 2, ...), {mm} and {yy} the month and year the booking was confirmed. Other text is printed as it is, for example RED/{mm}/{yy}/{ref}-{n}." },
  { key: "documents.hotel_confirm_days", group: "documents", label: "Hotel: booking counts as confirmed after", type: "integer", default: 1, required: true, min: 0, max: 14, unit: "days", help: "The Reservation Voucher says the booking is considered confirmed if the hotel does not revert within this time. 0 leaves the sentence out." },
  { key: "documents.voucher_emails", group: "documents", label: "Hotel voucher: Serene email addresses", type: "textarea", default: "info@serenetravels.lk\nsl.ops3@serenetravels.lk", maxLength: 400, help: "One address per line. Printed under the company name at the top of every Hotel Reservation Voucher, so the hotel knows where to reply." },
  { key: "documents.voucher_contacts", group: "documents", label: "Hotel voucher: company contacts at the foot", type: "textarea", default: "Accounts (Dep) Contact Number | 0717466507 / 0706846027\nReservation Hotline | 0717466434", maxLength: 600, help: "One per line as Label | numbers. Printed at the bottom of every Hotel Reservation Voucher." },
  { key: "documents.voucher_guide_room_policy", group: "documents", label: "Hotel voucher: guide room policy", type: "textarea", default: "", maxLength: 800, help: "The wording the hotel is told about a room for the guide or driver, one sentence or paragraph per line. Printed on every Hotel Reservation Voucher under Guide room policy; empty prints nothing." },
  { key: "documents.emergency_contacts", group: "documents", label: "Itinerary: emergency contacts", type: "textarea", default: "", maxLength: 800, help: "One contact per line, for example: Operations, Mr Perera, +94 77 123 4567. Printed on the Itinerary; empty prints nothing." },
  { key: "documents.itinerary_notes", group: "documents", label: "Itinerary: important notes", type: "textarea", default: "Activities are optional unless otherwise specified.\nThe itinerary may be adjusted depending on arrival and departure flight timings, traffic, weather and local operating conditions.\nThe quoted hotels and meal plans remain subject to availability and confirmation.", maxLength: 2000, help: "One note per line (check-in and check-out times, valuables, vehicle rules...). Printed on the Itinerary under Important notes." },
  { key: "documents.itinerary_tips", group: "documents", label: "Itinerary: travel tips", type: "textarea", default: "", maxLength: 2000, help: "One tip per line (SIM cards, currency, clothing, plug adapters...). Printed on the Itinerary under Tips." },
  { key: "documents.itinerary_about", group: "documents", label: "Itinerary: about Sri Lanka", type: "textarea", default: "Location | Sri Lanka is an island nation located in South Asia in the Indian Ocean, just southeast of India.\nCapital | Sri Jayawardenepura Kotte (administrative), Colombo (commercial)\nOfficial Language(s) | Sinhala and Tamil are the two official languages in Sri Lanka with English used as a link language and in administration.\nCurrency | Sri Lankan Rupee (LKR)\nPopulation | Approx. 22 million\nCuisine | Rice & Curry, Hoppers, Kottu Roti, Seafood, Ceylon Tea\nHistory | Over 2,500 years of living heritage showcased through sacred Buddhist temples, ancient rock fortresses like Sigiriya, UNESCO cities such as Kandy and Anuradhapura, colonial charm, and legendary Ramayana trails.\nClimate | Tropical, distinct dry and wet seasons\nWildlife | Elephants, leopards, monkeys, exotic birds, whales\nFestivals | Sinhala & Tamil New Year, Vesak, Kandy Perahera, Thai Pongal, Diwali, Ramazan and X Mas" },
  { key: "documents.itinerary_cancellation", group: "documents", label: "Itinerary: cancellation policy", type: "textarea", default: "Cancellations within 01 to 10 days of the arrival date - 100% of the value of the booking\nCancellations within 11 to 21 days of the arrival date - 50% of the value of the booking\nCancellations within 22 to 30 days of the arrival date - 25% of the value of the booking\nCancellations beyond 30 days of the arrival date - waived off", maxLength: 2000, help: "One line each, for example: Cancellations beyond 30 days of the arrival date - waived off. Printed under Cancellation and payment policies; empty leaves the heading out." },
  { key: "documents.itinerary_payment", group: "documents", label: "Itinerary: payment policy", type: "textarea", default: "Confirmation deposit: 25% of the total tour cost to be paid upon confirmation of the tour.\nBalance payment: 75% of the balance to be paid 30 days prior to the arrival date.\nBookings made within 30 days of arrival must be paid in full upon confirmation.\nBank charges: to be borne by the remitter.", maxLength: 2000, help: "One line each (deposit, balance, bank charges). Printed beside the cancellation policy." },
  { key: "documents.itinerary_payment_modes", group: "documents", label: "Itinerary: payment modes", type: "textarea", default: "TT (telegraphic transfer)\nFly remit\nLink based transfers - 3.5% surcharge will be applied\nCash on arrival (USD)\nUPI", maxLength: 1000, help: "One mode per line (TT, UPI, cash on arrival...)." },
  { key: "documents.itinerary_dos", group: "documents", label: "Itinerary: travel etiquette, do's", type: "textarea", default: "Dress modestly at religious sites - cover shoulders and knees.\nRemove shoes and hats before entering temples or sacred places.\nUse polite greetings like \"Ayubowan\" (hello/welcome).\nAsk before taking photos of locals, especially monks, women and children.\nRespect local customs during festivals, rituals and temple visits.\nTry local cuisine like rice and curry, hoppers, kottu and seafood.\nCarry cash for small shops and rural areas; cards are mainly accepted in cities.\nUse sunscreen and mosquito repellent for sun protection and insect-borne diseases.\nRespect wildlife - keep a safe distance and do not feed animals.\nFollow travel rules - use seatbelts, agree on tuk-tuk fares and drive cautiously.\nKeep the environment clean - dispose of litter responsibly.\nLearn basic Sinhala phrases to connect with locals.\nCheck weather and timing - monsoons affect coastal travel; allow extra time on roads.\nSupport local artisans by buying handicrafts and souvenirs.", maxLength: 3000, help: "One line each. Printed on the last page of the Itinerary, beside the don'ts." },
  { key: "documents.itinerary_donts", group: "documents", label: "Itinerary: travel etiquette, don'ts", type: "textarea", default: "Do not disrespect religion - avoid touching statues, monks or sacred objects.\nDo not show public affection near temples or in rural areas.\nDo not photograph without permission, especially in temples, schools and government sites.\nDo not touch someone's head, which is considered rude.\nDo not litter - fines are enforced for littering in public areas.\nDo not engage in drugs - strict penalties including imprisonment.\nDo not swim in unsafe areas - heed warning flags and local advice.\nDo not feed stray animals; it can be harmful and unsafe.\nDo not overpay for taxis or tuk-tuks - negotiate fares or insist on the meter.\nDo not ignore local laws - alcohol, smoking and traffic rules are enforced.", maxLength: 3000, help: "One line each." },

  // ---- City tours
  { key: "citytour.suggest_in_planner", group: "citytours", label: "Suggest city tours to Agents", type: "boolean", default: true, help: "Off hides every city tour from Step 6 at once; tours already on a quotation keep pricing." },
  { key: "citytour.group_size", group: "citytours", label: "Guests per group charge", type: "integer", default: 6, required: true, min: 1, max: 60, unit: "guests", help: "A stop's group charge (a jeep, a boat) is billed once for each full or part group: 7 guests make 2 groups. A stop can set its own size." },
  { key: "citytour.group_counts_children", group: "citytours", label: "Children count toward a group", type: "boolean", default: true, help: "Infants never count." },
  { key: "citytour.saarc_blank_same_as_foreign", group: "citytours", label: "A blank SAARC fee means the Foreign fee", type: "boolean", default: true, help: "Off: a SAARC guest cannot be priced for a stop until its SAARC fee is entered." },
  { key: "citytour.local_blank_is_free", group: "citytours", label: "A blank Local fee means free", type: "boolean", default: true, help: "Off: a Local guest cannot be priced for a stop until its Local fee is entered." },
  { key: "citytour.child_blank_same_as_adult", group: "citytours", label: "A blank child fee means the adult fee", type: "boolean", default: true, help: "Off: a child cannot be priced for a stop until its child fee is entered." },
  { key: "citytour.fees_include_vat", group: "citytours", label: "New stop fees include VAT", type: "boolean", default: true, help: "The starting value of the \"VAT included\" box on a new stop. A fee that includes VAT does not get the guest entry tax added." },
  { key: "citytour.default_duration_minutes", group: "citytours", label: "Default tour length", type: "integer", default: 240, required: true, min: 30, max: 720, unit: "minutes", help: "The starting value for a new city tour." },

  // ---- AI drafting
  { key: "ai.drafting_enabled", group: "ai", label: "Draft itinerary wording with AI", type: "boolean", default: true, help: "Shows a Draft with AI button on the City tours screen. It also needs the OpenAI key below; turn this off to stop it at once, whatever the key. Each press is one billed request." },
  { key: "ai.openai_api_key", group: "ai", label: "OpenAI API key", type: "secret", default: "", env: "OPENAI_API_KEY", maxLength: 256, help: "A restricted key from its own OpenAI project, with only Model capabilities set to Request. Write-only: once saved it is never shown again, only its last four characters." },
  { key: "ai.model", group: "ai", label: "OpenAI model", type: "text", default: "gpt-4.1-mini", required: true, maxLength: 80, help: "The model name as OpenAI lists it. A small, cheap model is enough for short itinerary wording." },

  // ---- Rate sync
  { key: "ratesync.enabled", group: "ratesync", label: "Read hotel rates from the Google Sheet every night", type: "boolean", default: false },
  { key: "ratesync.sheet_id", group: "ratesync", label: "Google Sheet ID", type: "text", default: "", maxLength: 120, help: "The long id in the sheet's address. Share the sheet (read-only) with the service account's email." },
  { key: "ratesync.auto_apply", group: "ratesync", label: "Apply new and changed rows that pass checks automatically", type: "boolean", default: true, help: "Rows that disappear from the sheet are only flagged, never ended automatically." },

  // ---- Notifications
  { key: "notifications.from_name", group: "notifications", label: "Sender name", type: "text", default: "Serene Travels", required: true, maxLength: 80 },
  { key: "notifications.reply_to", group: "notifications", label: "Reply-to address", type: "email", default: "" },
  { key: "notifications.email_enabled", group: "notifications", label: "Send emails", type: "boolean", default: true, help: "Turn off while testing so no real person is emailed." },

  // ---- Email service
  { key: "email.resend_api_key", group: "email", label: "Resend API key", type: "secret", default: "", env: "RESEND_API_KEY", maxLength: 256, help: "From the Resend dashboard (API Keys). A key with only the Sending access permission is enough. Write-only: once saved it is never shown again, only its last four characters." },
  { key: "email.from_address", group: "email", label: "Send emails from this address", type: "email", default: "", help: "Must be on a domain verified in Resend (SPF, DKIM, DMARC). Emails are sent only when both this and the key are set. Left empty, the EMAIL_FROM_ADDRESS environment variable is used." },

  // ---- Sign-in and access
  { key: "auth.registration_open", group: "access", label: "Agents can register themselves", type: "boolean", default: true, help: "New registrations still need Head Office to verify them." },
  { key: "auth.session_idle_minutes", group: "access", label: "Sign out after inactivity", type: "integer", default: 15, required: true, min: 5, max: 720, unit: "minutes", help: "A person who has not used the system for this long is signed out, after a warning a minute before." },
  { key: "auth.password_min_length", group: "access", label: "Minimum password length", type: "integer", default: 10, required: true, min: 8, max: 64, unit: "characters" },

  // ---- Google services
  { key: "system.place_photos_enabled", group: "google", label: "Photos of attractions from Google", type: "boolean", default: true, help: "Shows a Photos button beside a chosen attraction for Agents; pictures are looked up on Google and never stored (ADR 0008). Hotels have no photos: their button opens the hotel's website (ADR 0022). It also needs the Places API key below; turn this off to stop it at once, whatever the key." },
  { key: "google.places_api_key", group: "google", label: "Places API key (photos)", type: "secret", default: "", env: "GOOGLE_PLACES_API_KEY", maxLength: 256, help: "From Google Cloud, with the Places API (New) enabled. Restrict it to that API. Write-only: once saved it is never shown again, only its last four characters." },
  { key: "system.live_distances_enabled", group: "google", label: "Live distances from Google for planners", type: "boolean", default: true, help: "Shows a \"Find live\" button beside a distance, which asks Google for the road distance between two places as a suggestion (never saved by itself, never changes a price on its own). It also needs the Routes API key below; turn this off to stop it at once, whatever the key. Each press is one billed request." },
  { key: "google.routes_api_key", group: "google", label: "Routes API key (live distances)", type: "secret", default: "", env: "GOOGLE_ROUTES_API_KEY", maxLength: 256, help: "From Google Cloud, with the Routes API enabled. Use a separate key from the Places one so each can be restricted and limited alone, or paste the same key in both." },

  // ---- System
  {
    key: "system.splash_design",
    group: "system",
    label: "Welcome screen before sign-in",
    type: "select",
    default: "FULL_BLEED",
    options: [
      { value: "NONE", label: "None: go straight to sign-in" },
      { value: "FULL_BLEED", label: "Full bleed: the photo fills the screen" },
      { value: "ARCH", label: "The arch: red panel and the photo in an arch" },
      { value: "POSTCARD", label: "Postcard: a tilted card on cream" },
      { value: "JOURNEY", label: "The journey: quote, confirm, travel" },
    ],
    help: "Shown for a few seconds on the sign-in page, before the form; visitors can skip it. How often it shows is the next setting. To preview a design, open /login?splash=ARCH (FULL_BLEED, ARCH, POSTCARD or JOURNEY).",
  },
  {
    key: "system.splash_frequency",
    group: "system",
    label: "How often to show the welcome screen",
    type: "select",
    default: "EVERY_VISIT",
    options: [
      { value: "EVERY_VISIT", label: "Every visit to the sign-in page" },
      { value: "SESSION", label: "Once per browser session" },
    ],
    help: "It is never shown straight after signing out, a password reset or a registration, so those messages can be read. Skip, a click or any key ends it at once.",
  },
  { key: "system.demo_data_visible", group: "system", label: "Show demo data", type: "boolean", default: true, help: "Demo rates and records are flagged DEMO. Turn off before go-live." },
] as const satisfies readonly SettingDefinition[];

export type SettingKey = (typeof SETTING_DEFINITIONS)[number]["key"];

type DefinitionOf<K extends SettingKey> = Extract<(typeof SETTING_DEFINITIONS)[number], { key: K }>;

type ValueByType = {
  text: string;
  textarea: string;
  email: string;
  phone: string;
  url: string;
  integer: number;
  decimal: number;
  percent: number;
  money_usd: number;
  boolean: boolean;
  select: string;
  /** getSecret() reads these; getSetting() refuses them. */
  secret: string;
};

/** The TypeScript type of a setting's value, from its declared type: getSetting("pricing.usd_to_lkr") is a number. */
export type SettingValue<K extends SettingKey> = ValueByType[DefinitionOf<K>["type"]];

const BY_KEY: ReadonlyMap<string, SettingDefinition> = new Map(SETTING_DEFINITIONS.map((d) => [d.key, d]));

export function findDefinition(key: string): SettingDefinition | undefined {
  return BY_KEY.get(key);
}

/** True for a group only the administrator role may open or change (the Google API keys). */
export function groupIsAdminOnly(group: SettingGroupId | undefined): boolean {
  return SETTING_GROUPS.some((g) => g.id === group && g.adminOnly === true);
}
