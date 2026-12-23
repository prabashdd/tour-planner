import type { FieldDef } from "@/components/managed-form";

type Opt = { id: number; name: string };

/** The fields of the hotel details form, shared by "New hotel" and "Edit hotel". */
export function hotelFields(destinations: Opt[], types: Opt[], checkName?: (value: string) => Promise<string | null>): FieldDef[] {
  return [
    { kind: "text", name: "name", label: "Hotel name", required: true, check: checkName },
    { kind: "text", name: "code", label: "Short code", hint: "Optional; can be used instead of the name in the rate sheet" },
    { kind: "select", name: "destinationId", label: "Destination", required: true, blankLabel: "Choose…", options: destinations.map((d) => ({ value: String(d.id), label: d.name })) },
    { kind: "select", name: "typeId", label: "Type", blankLabel: "Not set", options: types.map((t) => ({ value: String(t.id), label: t.name })) },
    { kind: "select", name: "starRating", label: "Star rating", blankLabel: "Not rated", options: [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n} star${n === 1 ? "" : "s"}` })) },
    { kind: "text", name: "legalName", label: "Legal name" },
    { kind: "text", name: "address", label: "Address", wide: true },
    { kind: "text", name: "phone", label: "Phone" },
    { kind: "textarea", name: "email", label: "Reservations emails", rows: 2, hint: "One or more addresses, separated by commas or on separate lines" },
    { kind: "text", name: "website", label: "Website" },
    { kind: "time", name: "checkInTime", label: "Check-in time", hint: "24-hour, for example 14:00" },
    { kind: "time", name: "checkOutTime", label: "Check-out time", hint: "24-hour, for example 11:00" },
    { kind: "select", name: "babyCot", label: "Baby cot", blankLabel: "Not stated", options: [{ value: "COMPLIMENTARY", label: "Free" }, { value: "CHARGEABLE", label: "Charged (price in the hotel's rates)" }, { value: "ON_REQUEST", label: "On request" }, { value: "NOT_AVAILABLE", label: "Not available" }] },
    { kind: "select", name: "extraBeds", label: "Extra beds", blankLabel: "Not stated", options: [{ value: "AVAILABLE", label: "Available" }, { value: "ON_REQUEST", label: "On request" }, { value: "NOT_AVAILABLE", label: "Not available" }] },
    { kind: "checkbox", name: "childrenAllowed", label: "Children welcome" },
    { kind: "checkbox", name: "guideAccommodation", label: "Offers accommodation for the guide or driver", hint: "Where it does not, a tour's guide cost adds the guide's room charge for the nights spent here" },
    { kind: "checkbox", name: "offersSpecialRequests", label: "Offers conferences and gala dinners", hint: "Tick it to add the hotel's special request prices (hotel page, Special requests)" },
    { kind: "checkbox", name: "vatRegistered", label: "VAT registered" },
    { kind: "textarea", name: "paymentTerms", label: "Payment terms", rows: 3 },
    { kind: "textarea", name: "notes", label: "Notes", rows: 3 },
    { kind: "checkbox", name: "active", label: "Offered to Agents" },
  ];
}
