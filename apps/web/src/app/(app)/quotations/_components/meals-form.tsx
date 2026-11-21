"use client";

import { useActionState, useState } from "react";
import { EMPTY_FORM, type FormState } from "@/lib/form-state";
import { FormMessage } from "@/components/ui/form-message";
import { Button } from "@/components/ui/button";
import { StepButtons } from "./step-buttons";

export type MealNight = {
  date: string;
  label: string;
  destinationName: string;
  hotel: string | null;
  /** The chosen hotel cannot be priced with the meal plans as set: say why next to the plan that causes it. */
  problem?: string | null;
  mealPlan: string;
  outsideMeals: boolean;
  outsideDinner: boolean;
  dietary: Record<number, number>;
  restaurantId: number | null;
  restaurants: { id: number; name: string }[];
};

/**
 * Step 4: the meal plan, the dietary needs and the outside-meals box for each night (FR-4.1 to FR-4.8). Meals open only once
 * the hotel and room are chosen (FR-4.1); the outside-meals box shows for Half Board and Bed & Breakfast days only, and the
 * dinner box for Bed & Breakfast.
 */
export function MealsForm({
  action,
  quotationId,
  nights,
  mealPlans,
  dietary,
  guests,
  extraKm,
  tripType,
}: {
  action: (previous: FormState, formData: FormData) => Promise<FormState>;
  quotationId: number;
  nights: MealNight[];
  mealPlans: { code: string; name: string }[];
  dietary: { id: number; name: string }[];
  guests: number;
  extraKm: number;
  tripType: string;
}) {
  const [state, formAction] = useActionState(action, EMPTY_FORM);
  const [plans, setPlans] = useState<Record<string, string>>(() =>
    Object.fromEntries(nights.map((n) => [n.date, n.mealPlan])),
  );
  const open = nights.filter((n) => n.hotel);
  const sel =
    "h-11 w-full rounded-md border border-line-input bg-surface px-3 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25";

  return (
    <form action={formAction} className="flex flex-col gap-5">
      <FormMessage state={state} />
      <input type="hidden" name="quotationId" value={quotationId} />
      <input type="hidden" name="tripType" value={tripType} />
      <div
        key={`${state.message ?? ""}|${JSON.stringify(state.values ?? {})}`}
        className="flex flex-col gap-5"
      >
        {dietary.map((d) => (
          <input key={d.id} type="hidden" name="dietaryId" value={d.id} />
        ))}
        {open.length > 1 ? (
          <div>
            <Button
              variant="secondary"
              onClick={() => {
                const first = plans[open[0]!.date];
                setPlans(
                  Object.fromEntries(
                    nights.map((n) => [
                      n.date,
                      n.hotel ? first! : plans[n.date]!,
                    ]),
                  ),
                );
              }}
            >
              Use the first night&apos;s meal plan for every night
            </Button>
          </div>
        ) : null}

        {nights.map((n) => {
          const plan = plans[n.date] ?? "BB";
          return (
            <fieldset
              key={n.date}
              className={`rounded-lg border border-line p-4 ${n.hotel ? "" : "bg-page opacity-70"}`}
              disabled={!n.hotel}
            >
              <legend className="px-1 text-sm font-bold">
                {n.label} · {n.destinationName}
                {n.hotel ? (
                  <span className="font-normal text-muted"> · {n.hotel}</span>
                ) : null}
              </legend>
              {!n.hotel ? (
                <p className="text-sm text-muted">
                  Choose the hotel and room for {n.destinationName} on the
                  Accommodation step first: meals open after that (FR-4.1).
                </p>
              ) : (
                <>
                  {n.problem ? <p className="mb-3 rounded-md border border-brand/40 bg-brand-tint px-3 py-2 text-sm font-semibold text-brand-ink">{n.problem} Try another meal plan for this night or choose another hotel.</p> : null}
                <input type="hidden" name="date" value={n.date} />
                  <div className="grid gap-4 md:grid-cols-2">
                    <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
                      Meal plan
                      <select
                        name={`mealPlan.${n.date}`}
                        value={plan}
                        onChange={(e) =>
                          setPlans((p) => ({ ...p, [n.date]: e.target.value }))
                        }
                        className={sel}
                      >
                        {mealPlans.map((m) => (
                          <option key={m.code} value={m.code}>
                            {m.name} ({m.code})
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="flex flex-col justify-end gap-1">
                      {plan === "HB" || plan === "BB" ? (
                        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                          <input
                            type="checkbox"
                            name={`outside.${n.date}`}
                            defaultChecked={n.outsideMeals}
                            className="h-5 w-5 accent-brand"
                          />
                          <span>
                            <span className="font-semibold">
                              Other meals purchased outside the hotel
                            </span>
                            <span className="block text-xs text-muted">
                              Adds {extraKm} km to this day&apos;s transport
                            </span>
                          </span>
                        </label>
                      ) : null}
                      {plan === "BB" ? (
                        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                          <input
                            type="checkbox"
                            name={`dinner.${n.date}`}
                            defaultChecked={n.outsideDinner}
                            className="h-5 w-5 accent-brand"
                          />
                          <span>
                            <span className="font-semibold">
                              Dinner purchased outside the hotel
                            </span>
                            <span className="block text-xs text-muted">
                              Same extra {extraKm} km (counted once with the box
                              above)
                            </span>
                          </span>
                        </label>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-4">
                    <p className="text-sm font-semibold text-ink-2">
                      Dietary needs: how many of the {guests} guests
                    </p>
                    <div className="mt-2 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
                      {dietary.map((d) => (
                        <label
                          key={d.id}
                          className="flex flex-col gap-1 text-xs font-semibold text-muted"
                        >
                          {d.name}
                          <input
                            name={`diet.${n.date}.${d.id}`}
                            inputMode="numeric"
                            defaultValue={n.dietary[d.id] ?? ""}
                            placeholder="0"
                            className="h-10 rounded-md border border-line-input bg-surface px-3 text-sm font-normal text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
                          />
                        </label>
                      ))}
                    </div>
                  </div>

                  {plan === "HB" ||
                  plan === "BB" ||
                  plan === "RO" ||
                  plan === "BO" ? (
                    <label className="mt-4 flex max-w-md flex-col gap-1.5 text-sm font-semibold text-ink-2">
                      Restaurant for meals outside (optional)
                      <select
                        name={`restaurant.${n.date}`}
                        defaultValue={
                          n.restaurantId ? String(n.restaurantId) : ""
                        }
                        className={sel}
                      >
                        <option value="">None chosen</option>
                        {n.restaurants.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                      <span className="text-xs font-normal text-muted">
                        Only restaurants open that day that serve this
                        day&apos;s dietary needs are listed (FR-4.5).
                      </span>
                    </label>
                  ) : null}
                </>
              )}
            </fieldset>
          );
        })}
        <StepButtons back={`/quotations/${quotationId}/plan/stay`} />
      </div>
    </form>
  );
}
