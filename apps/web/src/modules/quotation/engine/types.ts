/** The shapes the pricing engine produces. Pure data, safe in client and server code. */
import type { Cents } from "@/modules/shared";
import type { ItineraryDay } from "./itinerary";

export type Section =
  | "ACCOMMODATION"
  | "INCLUSIONS"
  | "ARRIVAL"
  | "SPECIAL"
  | "TRANSPORT"
  | "EXTRA_MILEAGE"
  | "DRIVER_COSTS"
  | "GUIDE"
  | "ACTIVITIES"
  | "TUK_TUK"
  | "MISC"
  | "TAX"
  | "DISCOUNT";

export const SECTION_LABEL: Record<Section, string> = {
  ACCOMMODATION: "Accommodation",
  INCLUSIONS: "Hotel inclusions",
  ARRIVAL: "Arrival day charges",
  SPECIAL: "Special requests",
  TRANSPORT: "Transport",
  EXTRA_MILEAGE: "Outside-meal mileage",
  DRIVER_COSTS: "Driver and trip expenses",
  GUIDE: "Guide",
  ACTIVITIES: "Activities and entry fees",
  TUK_TUK: "Tuk Tuk",
  MISC: "Miscellaneous costs added by the Manager",
  TAX: "Tax",
  DISCOUNT: "Discounts",
};

/** One thing the quotation charges for, before the Agent's markup. Money is whole US cents. */
export type CostLine = {
  key: string;
  section: Section;
  label: string;
  /** Pricing method, child rule applied, the hotel's tax flags: whatever the reader needs to understand the line (FR-3.6, FR-7.7). */
  detail?: string;
  quantity: number;
  unitCents: Cents;
  /** What the line costs, before markup. */
  costCents: Cents;
  /** A guest entry fee: the guest entry tax applies to it (FR-7.3). The guide's own fee and jeep hire are not taxable. */
  taxable: boolean;
  /** The day it belongs to, where it belongs to one. */
  day?: string;
  notes?: string[];
};

/** A cost line with the Agent's markup built in, as the client sees it. */
export type PricedLine = CostLine & { sellCents: Cents };

export type AppliedDiscount = {
  promotionId: number;
  name: string;
  type: "PERCENTAGE" | "FIXED_AMOUNT" | "COMPLIMENTARY";
  /** A positive amount taken off the subtotal; 0 for a complimentary extra. */
  cents: Cents;
  description: string | null;
};

export type Totals = {
  currency: "USD";
  lines: PricedLine[];
  costCents: Cents;
  markupPercent: number;
  markupCents: Cents;
  /** Sum of the lines as billed (cost plus markup), before tax and discounts. */
  subtotalCents: Cents;
  taxPercent: number;
  /** The guest entry tax on the taxable lines as billed (FR-7.3). */
  taxCents: Cents;
  discounts: AppliedDiscount[];
  discountCents: Cents;
  totalCents: Cents;
};

export type IssueSeverity = "error" | "warning";

/** Something wrong or worth a look in the plan. Errors stop the quotation being submitted or finalized; a Draft may still be saved. */
export type Issue = {
  code: string;
  /** The wizard step to fix it on (1 trip, 2 destinations, 3 stay, 4 meals, 5 transport, 6 activities, 7 review). */
  step: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  severity: IssueSeverity;
  message: string;
  /** Set when the fix is on the costing sheet rather than on a wizard step. */
  where?: "sheet";
};

/** What the Agent and the client should know about one hotel stay: the child rule applied and why (FR-3.6), tax terms, cancellation. */
export type StayNote = {
  position: number;
  destination: string;
  property: string;
  /** The hotel's id in master data (absent on older snapshots): lets the Agent's page offer its photos. */
  propertyId?: number;
  /** Set when the hotel belongs to another destination than the stay's (the Agent chose it from a search). */
  hotelDestination?: string;
  roomType: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  taxIncluded: boolean | null;
  serviceChargeIncluded: boolean | null;
  cancellation: string[];
  /** One entry per room the party needs. */
  rooms: { label: string; explain: string[]; warnings: string[] }[];
  restrictions: string[];
  dietary: string[];
  inclusions: string[];
};

/** ADR 0073: the rate per person for a single, a double and a triple room (null where a hotel cannot take that many adults in one room). */
export type OccupancyRates = { single: Cents | null; double: Cents | null; triple: Cents | null };

export type PricedQuotation = Totals & {
  /** What priced it: the Agent's plan (absent on older snapshots) or the Manager's costing sheet. */
  basis?: "PLAN" | "SHEET";
  /** For a costing-sheet price: the price per person (twin share) the Manager quoted, and the option it is for. */
  perPerson?: { cents: Cents; option: string; childCents?: Cents };
  /** ADR 0073: the rate per person for a single, a double and a triple room, kept with the price. What an Agent is shown instead of the price. */
  occupancyRates?: OccupancyRates;
  computedAt: string;
  /** The exchange rate (LKR per USD) the rupee-priced items were converted at; kept so a Finalized quotation shows what it was built on. */
  usdToLkr: number;
  issues: Issue[];
  /** True when there are no errors: the plan can be submitted or finalized. */
  complete: boolean;
  stays: StayNote[];
  /** The day-by-day itinerary as presented (FR-8.1); frozen with the price when the quotation is Finalized. */
  itinerary: ItineraryDay[];
  summary: {
    nights: number | null;
    season: string | null;
    guests: number;
    seats: number | null;
    vehicle: string | null;
    guideType: string | null;
    totalKm: number;
  };
};
