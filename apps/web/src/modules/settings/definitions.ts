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

export type SettingGroupId = "company" | "pricing" | "quotation" | "invoice" | "ratesync" | "citytours" | "ai" | "google" | "notifications" | "access" | "system";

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
  { id: "invoice", label: "Invoices", description: "Invoice numbering (FR-12.4)." },
  { id: "citytours", label: "City tours", description: "Rules for pricing a city tour's stops (ADR 0015). Each tour and stop has its own settings on the City tours screen." },
  { id: "ai", label: "AI drafting", description: "Drafts the wording of city tour itineraries with OpenAI (ChatGPT). Head Office reads and approves every draft before it is saved. Only tour and stop names are sent, never guest or booking details. The key is write-only and stored encrypted. Administrators only.", adminOnly: true },
  { id: "ratesync", label: "Rate sync", description: "Reading hotel rates from the Google Sheet. The service account key is an environment variable, not set here." },
  { id: "google", label: "Google services", description: "Photos of hotels and attractions, and live road distances. Each has a switch and its own API key; the key is write-only and stored encrypted. Administrators only." , adminOnly: true },
  { id: "notifications", label: "Notifications", description: "Email sender details and switches (FR-13)." },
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
  { key: "company.document_footer", group: "company", label: "Voucher and invoice footer", type: "textarea", default: "", maxLength: 600, help: "A short line printed at the bottom of every PDF." },

  // ---- Pricing
  { key: "pricing.usd_to_lkr", group: "pricing", label: "Exchange rate", type: "decimal", default: 333, required: true, min: 1, max: 100000, unit: "LKR per USD", help: "Some rates (vehicle and per-km, Tuk Tuk fares, guide accommodation) are held in rupees and converted to US dollars with this rate (FR-9.2). The rate in force when a quotation is Finalized is stored on it. Replace the starting value with today's rate." },
  { key: "pricing.guest_entry_tax_percent", group: "pricing", label: "Tax on guest entry fees", type: "percent", default: 18, required: true, min: 0, max: 100, unit: "%", help: "Applies to guest entry fees only, not to the guide's own fee (FR-7.3, FR-7.4)." },
  { key: "pricing.outside_meal_extra_km", group: "pricing", label: "Extra distance when meals are bought outside the hotel", type: "integer", default: 15, required: true, min: 0, max: 200, unit: "km", help: "Added to the day's tour distance for Half Board or Bed & Breakfast days where the box is ticked (FR-4.7, FR-4.8)." },
  { key: "pricing.outside_meal_rate_per_km_lkr", group: "pricing", label: "Rate for that extra distance", type: "decimal", default: 0, required: true, min: 0, max: 100000, unit: "LKR per km", help: "FR-5.5. Not supplied by the business yet: until it is entered, the extra distance is costed at zero and flagged." },
  { key: "pricing.markup_review_threshold_percent", group: "pricing", label: "Manager review required below this markup", type: "percent", default: 8, required: true, min: 0, max: 100, unit: "%", help: "A quotation with less markup than this must be reviewed by the Manager (confirmed business rule, FRS 6.1 item 1)." },
  { key: "pricing.default_markup_percent", group: "pricing", label: "Default markup on a new quotation", type: "percent", default: 10, required: true, min: 0, max: 500, unit: "%", help: "Starting value; the Agent can change it per quotation. A starting figure to confirm with the business." },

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
  { key: "quotation.payment_terms", group: "quotation", label: "Payment terms", type: "textarea", default: "", maxLength: 1000, help: "Printed on the quotation (FR-9.4). The system does not take payment." },

  // ---- Invoices
  { key: "invoice.number_prefix", group: "invoice", label: "Invoice number prefix", type: "text", default: "INV", required: true, maxLength: 10 },
  { key: "invoice.number_digits", group: "invoice", label: "Digits in the running number", type: "integer", default: 5, required: true, min: 3, max: 10 },
  { key: "invoice.number_includes_year", group: "invoice", label: "Include the year and restart each year", type: "boolean", default: true },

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

  // ---- Sign-in and access
  { key: "auth.registration_open", group: "access", label: "Agents can register themselves", type: "boolean", default: true, help: "New registrations still need Head Office to verify them." },
  { key: "auth.session_idle_hours", group: "access", label: "Sign out after inactivity", type: "integer", default: 12, required: true, min: 1, max: 72, unit: "hours" },
  { key: "auth.password_min_length", group: "access", label: "Minimum password length", type: "integer", default: 10, required: true, min: 8, max: 64, unit: "characters" },

  // ---- Google services
  { key: "system.place_photos_enabled", group: "google", label: "Photos of hotels and attractions from Google", type: "boolean", default: true, help: "Shows a Photos button beside a chosen hotel or attraction for Agents, and fills the client link with a hotel's Google photos when Head Office has not uploaded its own (ADR 0018); pictures are looked up on Google and never stored (ADR 0008). It also needs the Places API key below; turn this off to stop it at once, whatever the key." },
  { key: "google.places_api_key", group: "google", label: "Places API key (photos)", type: "secret", default: "", env: "GOOGLE_PLACES_API_KEY", maxLength: 256, help: "From Google Cloud, with the Places API (New) enabled. Restrict it to that API. Write-only: once saved it is never shown again, only its last four characters." },
  { key: "system.live_distances_enabled", group: "google", label: "Live distances from Google for planners", type: "boolean", default: true, help: "Shows a \"Find live\" button beside a distance, which asks Google for the road distance between two places as a suggestion (never saved by itself, never changes a price on its own). It also needs the Routes API key below; turn this off to stop it at once, whatever the key. Each press is one billed request." },
  { key: "google.routes_api_key", group: "google", label: "Routes API key (live distances)", type: "secret", default: "", env: "GOOGLE_ROUTES_API_KEY", maxLength: 256, help: "From Google Cloud, with the Routes API enabled. Use a separate key from the Places one so each can be restricted and limited alone, or paste the same key in both." },

  // ---- System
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
