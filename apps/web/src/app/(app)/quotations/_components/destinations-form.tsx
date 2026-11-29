"use client";

import { useActionState, useState } from "react";
import { EMPTY_FORM, type FormState } from "@/lib/form-state";
import { FormMessage } from "@/components/ui/form-message";
import { SelectField } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { PlacePhotos } from "@/components/place-photos";
import { StepButtons } from "./step-buttons";

type Row = { destinationId: string; nights: string };

/** Step 2: the destinations and the nights at each (FR-2.7). The total is checked against the trip length as you type (FR-2.8). */
export function DestinationsForm({
  action,
  quotationId,
  destinations,
  initial,
  arrivalPointId,
  departurePointId,
  tripNights,
  needsPoints,
  tripType,
  photoIds = [],
}: {
  action: (previous: FormState, formData: FormData) => Promise<FormState>;
  quotationId: number;
  destinations: { id: number; name: string }[];
  initial: { destinationId: number; nights: number }[];
  arrivalPointId: number | null;
  departurePointId: number | null;
  tripNights: number | null;
  needsPoints: boolean;
  tripType: string;
  /** The destinations that show a Photos button (Agents, where Google has photos or Head Office uploaded some; ADR 0023, 0024). */
  photoIds?: number[];
}) {
  const [state, formAction] = useActionState(action, EMPTY_FORM);
  const errors = state.fieldErrors ?? {};
  const [rows, setRows] = useState<Row[]>(
    initial.length
      ? initial.map((r) => ({
          destinationId: String(r.destinationId),
          nights: String(r.nights),
        }))
      : [{ destinationId: "", nights: "" }],
  );
  const assigned = rows.reduce((s, r) => s + (Number(r.nights) || 0), 0);
  const matches = tripNights !== null && assigned === tripNights;
  const toOption = (d: { id: number; name: string }) => (
    <option key={d.id} value={d.id}>
      {d.name}
    </option>
  );
  const options = destinations.map(toOption);
  // For the meeting and leaving points the airports are suggested first, above "Not set" and the other places.
  const isAirport = (d: { name: string }) => /airport/i.test(d.name);
  const pointOptions = (
    <>
      {destinations.filter(isAirport).map(toOption)}
      <option value="">Not set (no airport transfer)</option>
      {destinations.filter((d) => !isAirport(d)).map(toOption)}
    </>
  );

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <FormMessage state={state} />
      <input type="hidden" name="quotationId" value={quotationId} />
      <input type="hidden" name="tripType" value={tripType} />
      <div
        key={`${state.message ?? ""}|${JSON.stringify(state.values ?? {})}`}
        className="flex flex-col gap-6"
      >
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 text-base font-bold">
            Where the group stays, in order
          </legend>
          {rows.map((row, i) => (
            <div
              key={i}
              className="grid items-start gap-3 sm:grid-cols-[minmax(0,1fr)_8rem_auto]"
            >
              <div className="flex flex-col gap-2">
                <SelectField
                  label={`Destination ${i + 1}`}
                  name="destinationId"
                  value={row.destinationId}
                  onChange={(e) =>
                    setRows((r) =>
                      r.map((x, j) =>
                        j === i ? { ...x, destinationId: e.target.value } : x,
                      ),
                    )
                  }
                >
                  <option value="">Choose…</option>
                  {options}
                </SelectField>
                {row.destinationId && photoIds.includes(Number(row.destinationId)) ? (
                  <div>
                    <PlacePhotos
                      key={row.destinationId}
                      kind="destination"
                      id={Number(row.destinationId)}
                      name={
                        destinations.find(
                          (d) => String(d.id) === row.destinationId,
                        )?.name ?? "Destination"
                      }
                    />
                  </div>
                ) : null}
              </div>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor={`nights-${i}`}
                  className="text-sm font-semibold text-ink-2"
                >
                  Nights
                </label>
                <input
                  id={`nights-${i}`}
                  name="nights"
                  inputMode="numeric"
                  value={row.nights}
                  onChange={(e) =>
                    setRows((r) =>
                      r.map((x, j) =>
                        j === i ? { ...x, nights: e.target.value } : x,
                      ),
                    )
                  }
                  className="h-11 w-full rounded-md border border-line-input bg-surface px-3.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                {/* the height of the label above the other boxes, so Remove sits level with them */}
                <span aria-hidden="true" className="hidden text-sm leading-5 sm:block">
                  &nbsp;
                </span>
                <Button
                  variant="ghost"
                  onClick={() =>
                    setRows((r) =>
                      r.length > 1 ? r.filter((_, j) => j !== i) : r,
                    )
                  }
                  disabled={rows.length < 2}
                  aria-label={`Remove destination ${i + 1}`}
                >
                  Remove
                </Button>
              </div>
            </div>
          ))}
          {errors.destinations ? (
            <p role="alert" className="text-xs font-semibold text-brand-ink">
              {errors.destinations}
            </p>
          ) : null}
          <div>
            <Button
              variant="secondary"
              onClick={() =>
                setRows((r) => [...r, { destinationId: "", nights: "" }])
              }
            >
              Add another destination
            </Button>
          </div>
          <p
            role="status"
            className={`rounded-md border px-3 py-2 text-sm font-semibold ${matches ? "border-status-confirmed-fg/30 bg-status-confirmed-bg text-status-confirmed-fg" : "border-brand/40 bg-brand-tint text-brand-ink"}`}
          >
            {tripNights === null
              ? "Set the trip dates on step 1 first: the nights here must add up to the trip."
              : matches
                ? `${assigned} nights assigned: matches the ${tripNights}-night trip.`
                : `${assigned} night${assigned === 1 ? "" : "s"} assigned but the trip is ${tripNights} night${tripNights === 1 ? "" : "s"} long (${tripNights - assigned > 0 ? `${tripNights - assigned} more needed` : `${assigned - tripNights} too many`}).`}
          </p>
        </fieldset>

        {needsPoints ? (
          <fieldset className="grid gap-4 sm:grid-cols-2">
            <legend className="mb-3 text-base font-bold">
              Meeting and leaving points
            </legend>
            <SelectField
              label="The guest is met at"
              name="arrivalPointId"
              defaultValue={arrivalPointId ? String(arrivalPointId) : ""}
              error={errors.arrivalPointId}
              hint="Usually the airport. The drive from here to the first destination is charged and used to see what fits on day one."
            >
              {pointOptions}
            </SelectField>
            <SelectField
              label="The guest is dropped at"
              name="departurePointId"
              defaultValue={departurePointId ? String(departurePointId) : ""}
              hint="Usually the airport. Used for the last-day timing."
            >
              {pointOptions}
            </SelectField>
          </fieldset>
        ) : (
          <>
            <input
              type="hidden"
              name="arrivalPointId"
              value={arrivalPointId ?? ""}
            />
            <input
              type="hidden"
              name="departurePointId"
              value={departurePointId ?? ""}
            />
          </>
        )}
        <StepButtons back={`/quotations/${quotationId}/plan/trip`} />
      </div>
    </form>
  );
}
