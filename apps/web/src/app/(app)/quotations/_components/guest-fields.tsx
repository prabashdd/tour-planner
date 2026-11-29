import { TextAreaField, TextField } from "@/components/ui/field";

/** A traveller already named (the Agent's, or the reservation's), to start the form from. */
export type ExistingGuest = { name: string; nationality?: string; kind?: string };

export const KIND_LABEL = { ADULT: "Adult", KID: "Child", INFANT: "Infant" } as const;

export type Party = { adults: number; kidAges: number[]; infants: number };

/** The traveller rows to fill in: one per adult, child and infant on the quotation (FR-11.4). */
function partyRows(
  party: Party,
  existing: ExistingGuest[] = [],
): { kind: "ADULT" | "KID" | "INFANT"; name: string; nationality: string }[] {
  const kinds = [
    ...Array<"ADULT">(party.adults).fill("ADULT"),
    ...Array<"KID">(party.kidAges.length).fill("KID"),
    ...Array<"INFANT">(party.infants).fill("INFANT"),
  ] as ("ADULT" | "KID" | "INFANT")[];
  return kinds.map((kind, i) => ({
    kind,
    name: existing[i]?.name ?? "",
    nationality: existing[i]?.nationality ?? "",
  }));
}

export function GuestFields({
  id,
  party,
  lead,
  existing,
  nationality,
  values,
  errors,
}: {
  /** The quotation id, for a form that does not carry it already. */
  id?: number;
  party: Party;
  lead: { name: string; email: string; phone: string; requests: string };
  existing?: ExistingGuest[];
  nationality: string;
  /** What the form held when the server turned it down, to put back (a form that resets itself would lose it). */
  values?: Record<string, string>;
  /** The server's message for each field. */
  errors?: Record<string, string>;
}) {
  const rows = partyRows(party, existing);
  const val = (name: string, fallback: string) => values?.[name] ?? fallback;
  return (
    <>
      {id !== undefined ? <input type="hidden" name="quotationId" value={id} /> : null}
      <input type="hidden" name="guestCount" value={rows.length} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Lead guest"
          name="leadName"
          defaultValue={val("leadName", lead.name)}
          error={errors?.leadName}
          required
          autoComplete="off"
        />
        <TextField
          label="Email"
          name="leadEmail"
          type="email"
          defaultValue={val("leadEmail", lead.email)}
          error={errors?.leadEmail}
          hint="An email address or a phone number is needed."
        />
        <TextField label="Phone" name="leadPhone" defaultValue={val("leadPhone", lead.phone)} />
      </div>
      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm font-semibold text-ink-2">Travellers</legend>
        {rows.map((r, i) => (
          <div
            key={i}
            className="grid gap-3 sm:grid-cols-[8rem_1fr_1fr] sm:items-end"
          >
            <input type="hidden" name={`g${i}kind`} value={r.kind} />
            <p className="text-sm font-semibold text-muted sm:pb-3">
              {KIND_LABEL[r.kind]}{" "}
              {rows.slice(0, i + 1).filter((x) => x.kind === r.kind).length}
            </p>
            <TextField
              label="Full name"
              name={`g${i}name`}
              defaultValue={val(`g${i}name`, r.name)}
              error={errors?.[`guests.${i}.name`]}
              required
              autoComplete="off"
            />
            <TextField
              label="Nationality"
              name={`g${i}nat`}
              defaultValue={val(`g${i}nat`, r.nationality || nationality)}
              autoComplete="off"
            />
          </div>
        ))}
      </fieldset>
      <TextAreaField
        label="Special requests"
        name="requests"
        defaultValue={val("requests", lead.requests)}
        error={errors?.requests}
        hint="Dietary needs, celebrations, anything the hotels and the driver should know."
      />
    </>
  );
}

