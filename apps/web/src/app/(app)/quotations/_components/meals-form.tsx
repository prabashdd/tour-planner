"use client";

import { useActionState, useState } from "react";
import { EMPTY_FORM, type FormState } from "@/lib/form-state";
import { FormMessage } from "@/components/ui/form-message";
import { StepButtons } from "./step-buttons";

export type MealNight = {
  date: string;
  /** The first night is the arrival day and the last date (no night) is the departure day: each can have extra meals of its own. */
  kind: "ARRIVAL" | "NIGHT" | "DEPARTURE";
  label: string;
  destinationName: string;
  hotel: string | null;
  /** The chosen hotel cannot be priced with the meal plan as set on the Accommodation step: say why. */
  problem?: string | null;
  /** The hotel's meal plan for the night ("" on the departure day). It is not shown here, but it decides which boxes a night has, and travels with the form. */
  mealPlan: string;
  outsideMeals: boolean;
  /** The meals bought outside the hotel: any of "BREAKFAST", "LUNCH" and "DINNER". */
  extraMeals: string[];
  dietary: Record<number, number>;
  /** The restaurant chosen for each meal outside the hotel, by meal. */
  mealRestaurants: Record<string, number>;
  /** A restaurant chosen for the whole day before each meal had its own: the starting choice of every meal ticked. */
  restaurantId: number | null;
  restaurants: { id: number; name: string; category: string | null }[];
};

/** The charges of the arrival day: the mandatory ones are listed as included, the on-request ones can be ticked (ADR 0050). */
export type ArrivalOffer = { mandatory: string[]; optional: { id: number; name: string; checked: boolean }[] };

const MEAL_CHOICES = [
  { value: "BREAKFAST", label: "Breakfast" },
  { value: "LUNCH", label: "Lunch" },
  { value: "DINNER", label: "Dinner" },
];

const sel = "h-11 w-full rounded-md border border-line-input bg-surface px-3 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25";

/** A restaurant for the meals outside: narrow the day's list by cuisine category, then choose. Only the restaurant is saved. */
function RestaurantPicker({ name, label, restaurants, categories, initialId }: { name: string; label: string; restaurants: MealNight["restaurants"]; categories: string[]; initialId: number | null }) {
  const initial = restaurants.find((r) => r.id === initialId);
  const [category, setCategory] = useState(initial?.category ?? "");
  const [picked, setPicked] = useState(initialId ? String(initialId) : "");
  const shown = restaurants.filter((r) => !category || r.category === category);
  const current = shown.some((r) => String(r.id) === picked) ? picked : "";
  return (
    <div className="mt-4 grid max-w-2xl gap-3 sm:grid-cols-2">
      <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
        Restaurant category
        <select value={category} onChange={(e) => setCategory(e.target.value)} className={sel}>
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
        {label}
        <select name={name} value={current} onChange={(e) => setPicked(e.target.value)} className={sel}>
          <option value="">None chosen</option>
          {shown.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
              {r.category ? ` (${r.category})` : ""}
            </option>
          ))}
        </select>
      </label>
      <span className="text-xs font-normal text-muted sm:col-span-2">
        {category && !shown.length ? `No ${category} restaurant is open this day for these dietary needs. ` : ""}
        Only restaurants open that day that serve this day&apos;s dietary needs are listed (FR-4.5).
      </span>
    </div>
  );
}

/** One meal outside the hotel: its box, and once ticked its own restaurant (the meals of a day can be at different restaurants). */
function MealRow({ n, meal, categories }: { n: MealNight; meal: { value: string; label: string }; categories: string[] }) {
  const [checked, setChecked] = useState(n.extraMeals.includes(meal.value));
  return (
    <div className="flex flex-col">
      <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm font-semibold">
        <input type="checkbox" name={`extra.${n.date}`} value={meal.value} checked={checked} onChange={(e) => setChecked(e.target.checked)} className="h-5 w-5 accent-brand" />
        {meal.label}
      </label>
      {checked ? <RestaurantPicker name={`restaurant.${n.date}.${meal.value}`} label={`Restaurant for ${meal.label.toLowerCase()} (optional)`} restaurants={n.restaurants} categories={categories} initialId={n.mealRestaurants[meal.value] ?? n.restaurantId} /> : null}
    </div>
  );
}

/**
 * What one day's card holds: the Extra Meals box on top; once it is ticked, the meals bought outside the hotel (Breakfast, Lunch, Dinner:
 * one or more) and the restaurant list; then the dietary needs, and on the arrival day the arrival charges. Every day has it, the arrival
 * day and the departure day included.
 */
function DayBody({ n, dietary, guests, extraKm, categories, arrival }: { n: MealNight; dietary: { id: number; name: string }[]; guests: number; extraKm: number; categories: string[]; arrival: ArrivalOffer | null }) {
  const [on, setOn] = useState(n.outsideMeals || n.extraMeals.length > 0);
  return (
    <>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
        <input type="checkbox" name={`outside.${n.date}`} checked={on} onChange={(e) => setOn(e.target.checked)} className="h-5 w-5 accent-brand" />
        <span>
          <span className="font-semibold">Extra Meals</span>
          <span className="block text-xs text-muted">Meals bought outside the hotel: adds {extraKm} km to this day&apos;s transport</span>
        </span>
      </label>
      {on ? (
        <div className="mt-3 flex flex-col gap-2 rounded-md border border-line bg-page p-3">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-semibold text-ink-2">Meals outside the hotel (tick one or more; each can be at its own restaurant)</legend>
            {MEAL_CHOICES.map((c) => (
              <MealRow key={c.value} n={n} meal={c} categories={categories} />
            ))}
          </fieldset>
        </div>
      ) : null}

      <div className="mt-4">
        <p className="text-sm font-semibold text-ink-2">Dietary needs: how many of the {guests} guests</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-4">
          {dietary.map((d) => (
            <label key={d.id} className="flex flex-col gap-1 text-xs font-semibold text-muted">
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

      {n.kind === "ARRIVAL" && arrival ? (
        <div className="mt-4 rounded-md border border-line p-3">
          <p className="text-sm font-semibold text-ink-2">Arrival day charges</p>
          {arrival.mandatory.length ? (
            <p className="mt-1 text-sm">
              <span className="font-semibold">Added to every quotation:</span> {arrival.mandatory.join(", ")}.
            </p>
          ) : null}
          {arrival.optional.length ? (
            <fieldset className="mt-2">
              <legend className="text-xs text-muted">On request (tick any); the Manager sets the amounts</legend>
              <div className="mt-1 flex flex-wrap gap-x-6 gap-y-2">
                {arrival.optional.map((c) => (
                  <label key={c.id} className="flex cursor-pointer items-center gap-2 text-sm">
                    <input type="checkbox" name="arrivalCharge" value={c.id} defaultChecked={c.checked} className="h-5 w-5 accent-brand" />
                    {c.name}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

/**
 * Step 4, Extra Meals: for each day, the Extra Meals box on top, the dietary needs and a restaurant (FR-4.1 to FR-4.8). The hotel's meal
 * plan is chosen with the hotel on the Accommodation step (ADR 0045) and is not shown here; each night's plan travels with the form so
 * saving this step never changes it. Days open only once the hotel and room are chosen (FR-4.1). Every day, the arrival day and the
 * departure day included, can have Breakfast, Lunch and Dinner outside the hotel, one or more (ADR 0048), and the arrival day has its
 * charges (ADR 0050).
 */
export function MealsForm({
  action,
  quotationId,
  nights,
  dietary,
  guests,
  extraKm,
  tripType,
  categories,
  arrival,
}: {
  action: (previous: FormState, formData: FormData) => Promise<FormState>;
  quotationId: number;
  nights: MealNight[];
  dietary: { id: number; name: string }[];
  guests: number;
  extraKm: number;
  tripType: string;
  categories: string[];
  arrival: ArrivalOffer | null;
}) {
  const [state, formAction] = useActionState(action, EMPTY_FORM);

  return (
    <form action={formAction} className="flex flex-col gap-5">
      <FormMessage state={state} />
      <input type="hidden" name="quotationId" value={quotationId} />
      <input type="hidden" name="tripType" value={tripType} />
      {arrival ? <input type="hidden" name="arrivalChargesShown" value="1" /> : null}
      <div key={`${state.message ?? ""}|${JSON.stringify(state.values ?? {})}`} className="flex flex-col gap-10">
        {dietary.map((d) => (
          <input key={d.id} type="hidden" name="dietaryId" value={d.id} />
        ))}
        {nights.map((n) => (
          <fieldset key={n.date} className={`rounded-xl border-2 border-line p-5 shadow-sm ${n.hotel ? "bg-surface" : "bg-page opacity-70"}`} disabled={!n.hotel}>
            <legend className="rounded-md bg-brand px-3 py-1 text-sm font-bold text-white">
              {n.label} · {n.destinationName}
              {n.hotel ? <span className="font-normal text-white/80"> · {n.hotel}</span> : null}
            </legend>
            {!n.hotel ? (
              <p className="text-sm text-muted">Choose the hotel and room for {n.destinationName} on the Accommodation step first: extra meals open after that (FR-4.1).</p>
            ) : (
              <>
                {n.problem ? <p className="mb-3 rounded-md border border-brand/40 bg-brand-tint px-3 py-2 text-sm font-semibold text-brand-ink">{n.problem} Change the meal plan on the Accommodation step, or choose another hotel.</p> : null}
                <input type="hidden" name="date" value={n.date} />
                <input type="hidden" name={`mealPlan.${n.date}`} value={n.mealPlan} />
                <DayBody n={n} dietary={dietary} guests={guests} extraKm={extraKm} categories={categories} arrival={arrival} />
              </>
            )}
          </fieldset>
        ))}
        <StepButtons back={`/quotations/${quotationId}/plan/stay`} />
      </div>
    </form>
  );
}
