"use client";

import { useActionState, useState } from "react";
import { EMPTY_FORM, type FormState } from "@/lib/form-state";
import { FormMessage } from "@/components/ui/form-message";
import { SelectField, TextAreaField, TextField } from "@/components/ui/field";
import { addDaysIso, isIsoDate, MIN_TRIP_NIGHTS } from "@/modules/quotation";
import { StepButtons } from "./step-buttons";

type Values = {
  clientName: string;
  tripType: string;
  nationality: string;
  startDate: string;
  endDate: string;
  arrivalFlight: string;
  arrivalTime: string;
  departureFlight: string;
  departureTime: string;
  adults: number | "";
  kidAges: number[];
  infants: number;
  notes: string;
};

/** Step 1: the trip (FR-2.2, FR-2.3, FR-2.5, FR-2.9, FR-2.10). The total guest count is calculated as the numbers change. */
export function TripForm({
  action,
  quotationId,
  values,
  nationalities,
  tripTypes,
  season,
  returnTo,
}: {
  action: (previous: FormState, formData: FormData) => Promise<FormState>;
  quotationId: number;
  values: Values;
  nationalities: { code: string; name: string }[];
  tripTypes: { value: string; label: string }[];
  season: string | null;
  /** "sheet": a quotation priced on the costing sheet goes back to it after saving. */
  returnTo?: "sheet";
}) {
  const [state, formAction] = useActionState(action, EMPTY_FORM);
  const typed = state.values;
  const errors = state.fieldErrors ?? {};
  const v = (name: keyof Values, fallback: string) =>
    typed && name in typed ? (typed[name] ?? "") : fallback;

  const typedAges =
    typed && "kidAge" in typed
      ? typed.kidAge.split(",").filter(Boolean).map(Number)
      : null;
  const [ages, setAges] = useState<number[]>(typedAges ?? values.kidAges);
  const [adults, setAdults] = useState<string>(
    String(v("adults", String(values.adults))),
  );
  const [infants, setInfants] = useState<string>(
    String(v("infants", String(values.infants))),
  );
  const total = (Number(adults) || 0) + ages.length + (Number(infants) || 0);
  // The end date cannot be picked before the start date (and a plan spans at least MIN_TRIP_NIGHTS nights): the picker greys out the earlier days.
  const [startDate, setStartDate] = useState<string>(v("startDate", values.startDate));
  const earliestEnd = isIsoDate(startDate) ? addDaysIso(startDate, MIN_TRIP_NIGHTS) : undefined;

  const setKidCount = (n: number) =>
    setAges((a) =>
      n > a.length
        ? [...a, ...Array<number>(n - a.length).fill(5)]
        : a.slice(0, n),
    );

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <FormMessage state={state} />
      <input type="hidden" name="quotationId" value={quotationId} />
      {returnTo ? <input type="hidden" name="returnTo" value={returnTo} /> : null}
      {/* React resets an uncontrolled form after an action: remounting on a new result puts the typed values back into selects and dates too. */}
      <div
        key={`${state.message ?? ""}|${JSON.stringify(typed ?? {})}`}
        className="flex flex-col gap-6"
      >
        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-3 text-base font-bold">The guests</legend>
          <TextField
            label="Client or group name"
            name="clientName"
            defaultValue={v("clientName", values.clientName)}
            error={errors.clientName}
            hint="Shown on the quotation"
          />
          <SelectField
            label="Trip type"
            name="tripType"
            defaultValue={v("tripType", values.tripType)}
            error={errors.tripType}
            required
            hint="Round Tour: hotels, transport and activities. Accommodation Only or Transport Only skip the other part."
          >
            {tripTypes.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Nationality"
            name="nationality"
            defaultValue={v("nationality", values.nationality)}
            error={errors.nationality}
            required
            hint="Prices depend on it (entry fees, hotel markets, sightseeing fees)"
          >
            <option value="">Choose…</option>
            {nationalities.map((n) => (
              <option key={n.code} value={n.code}>
                {n.name}
              </option>
            ))}
          </SelectField>
        </fieldset>

        <fieldset className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <legend className="mb-3 text-base font-bold">
            Dates and flights
          </legend>
          <TextField
            label="Start date"
            name="startDate"
            type="date"
            defaultValue={v("startDate", values.startDate)}
            onChange={(e) => setStartDate(e.target.value)}
            error={errors.startDate}
            required
          />
          <TextField
            label="End date"
            name="endDate"
            type="date"
            defaultValue={v("endDate", values.endDate)}
            min={earliestEnd}
            error={errors.endDate}
            required
            hint="At least 2 nights after the start"
          />
          <div className="sm:col-span-2 lg:col-span-2">
            <p className="text-sm font-semibold text-ink-2">Pricing season</p>
            <p className="mt-2 text-sm">
              {season ? (
                <strong>{season}</strong>
              ) : (
                <span className="text-muted">
                  Worked out from the dates once they are saved
                </span>
              )}
            </p>
          </div>
          <TextField
            label="Arrival flight"
            name="arrivalFlight"
            defaultValue={v("arrivalFlight", values.arrivalFlight)}
            error={errors.arrivalFlight}
            placeholder="UL 504"
          />
          <TextField
            label="Arrives at (local time)"
            name="arrivalTime"
            type="time"
            defaultValue={v("arrivalTime", values.arrivalTime)}
            error={errors.arrivalTime}
            hint="Optional now. Without it the first day is planned for a standard arrival time; the flight is asked for when the client confirms."
          />
          <TextField
            label="Departure flight"
            name="departureFlight"
            defaultValue={v("departureFlight", values.departureFlight)}
            error={errors.departureFlight}
            placeholder="UL 505"
          />
          <TextField
            label="Departs at (local time)"
            name="departureTime"
            type="time"
            defaultValue={v("departureTime", values.departureTime)}
            error={errors.departureTime}
            hint="Optional now. Without it the last day is planned for a standard departure time."
          />
        </fieldset>

        <fieldset className="flex flex-col gap-4">
          <legend className="mb-3 text-base font-bold">
            Pax Details
          </legend>
          <div className="grid gap-4 sm:grid-cols-3">
            <TextField
              label="Adults (age 12 and over)"
              name="adults"
              inputMode="numeric"
              defaultValue={adults}
              onChange={(e) => setAdults(e.target.value)}
              error={errors.adults}
              required
            />
            <SelectField
              label="Kids (5 to 11, below 12)"
              name="kidCount"
              value={String(ages.length)}
              onChange={(e) => setKidCount(Number(e.target.value))}
              hint="Hotels charge kids by their exact age. A child below 5 is an infant."
            >
              {Array.from({ length: 13 }, (_, n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </SelectField>
            <TextField
              label="Infants (below 5)"
              name="infants"
              inputMode="numeric"
              defaultValue={infants}
              onChange={(e) => setInfants(e.target.value)}
              error={errors.infants}
            />
          </div>
          {ages.length ? (
            <div className="grid gap-3 sm:grid-cols-4 lg:grid-cols-6">
              {ages.map((age, i) => (
                <SelectField
                  key={i}
                  label={`Kid ${i + 1}: age`}
                  name="kidAge"
                  value={String(age)}
                  onChange={(e) =>
                    setAges((a) =>
                      a.map((x, j) => (j === i ? Number(e.target.value) : x)),
                    )
                  }
                >
                  {/* 5 to 11; an older quotation may hold a younger age, which stays on the list so the form shows it (the plan warns about it) */}
                  {Array.from({ length: 10 }, (_, n) => n + 2)
                    .filter((n) => n >= 5 || n === age)
                    .map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </SelectField>
              ))}
            </div>
          ) : null}
          {errors.kidAges ? (
            <p className="text-xs font-semibold text-brand-ink">
              {errors.kidAges}
            </p>
          ) : null}
          <p className="text-sm">
            Total guests: <strong>{total}</strong>
          </p>
        </fieldset>

        <TextAreaField
          label="Notes"
          name="notes"
          defaultValue={v("notes", values.notes)}
          error={errors.notes}
          hint="Anything to remember about this trip (not shown on the quotation)"
        />
        <StepButtons />
      </div>
    </form>
  );
}
