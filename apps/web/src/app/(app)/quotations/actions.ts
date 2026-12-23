"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { notifySoon } from "@/lib/notify";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission, requireUser } from "@/modules/identity/server";
import {
  addActivity,
  addCityTour,
  addGuideAccommodation,
  addMiscCost,
  addTransportCost,
  approveQuotation,
  cancelQuotation,
  chooseStay,
  createQuotation,
  duplicateQuotation,
  agentConfirm,
  finalizeQuotation,
  quoteExpresswayToll,
  removeActivity,
  removeMiscCost,
  setReviewPromotion,
  removeStay,
  removeTransportCost,
  returnToAgent,
  saveDayNote,
  saveDestinations,
  saveMeals,
  saveSpecialRequests,
  setStayMealPlan,
  savePricing,
  saveTransport,
  setCityTourStops,
  setCityTourTexts,
  setDayExtraKm,
  setDefaultDistancesRemoved,
  setManagerExtraKm,
  saveTrip,
  setTukTuk,
  submitForReview,
  withdrawSubmission,
  type DayMealInput,
  type SpecialRequestInput,
  type TollQuote,
} from "@/modules/quotation/server";
import { SPECIAL_EVENT_CODES } from "@/modules/masterdata";
import { STEPS, stepApplies, type StepNumber } from "@/modules/quotation";
import { isDomainError, parseUsd } from "@/modules/shared";
import { guestsFrom } from "./guests-from-form";
import { bool, errorState, ids, idOrNull, intOrNull, numOrNull, str } from "@/lib/form-data";
import type { FormState } from "@/lib/form-state";

const quotationId = (fd: FormData): number => {
  const n = Number(str(fd, "quotationId"));
  if (!Number.isInteger(n) || n < 1) throw new Error("Missing quotation");
  return n;
};

const OK = (message: string): FormState => ({ ok: true, message });

/** After a wizard step: "Save and continue" goes to the next step, "Save draft" stays and says so. */
function afterStep(fd: FormData, id: number, step: number): never {
  const tripType = str(fd, "tripType");
  let next = step + 1;
  while (next < 7 && !stepApplies(next as StepNumber, tripType)) next++; // skip steps the trip type does not use
  const goOn = str(fd, "intent") === "continue";
  const slug = STEPS[(goOn ? next : step) - 1]!.slug;
  const base = slug === "review" ? `/quotations/${id}` : `/quotations/${id}/plan/${slug}`;
  redirect(goOn ? base : `${base}?saved=1`);
}

// ---------------------------------------------------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------------------------------------------------

/** ADR 0068: a Manager or Head Office user chooses the Agent company first; the form sends it as "companyId" (an Agent sends nothing). */
export async function startPlanAction(formData: FormData): Promise<void> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_CREATE);
  let id: number;
  try {
    id = (await createQuotation(actor, {}, { companyId: str(formData, "companyId") || null })).id;
  } catch (error) {
    if (isDomainError(error) && error.fieldErrors?.companyId) redirect("/plan-tour?company=needed");
    throw error;
  }
  redirect(`/quotations/${id}/plan/trip`);
}

export async function copyQuotationAction(formData: FormData): Promise<void> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_CREATE);
  const { id } = await duplicateQuotation(actor, quotationId(formData));
  redirect(`/quotations/${id}/plan/trip`);
}

// ---------------------------------------------------------------------------------------------------------------------
// Steps 1 to 6
// ---------------------------------------------------------------------------------------------------------------------

export async function saveTripAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_CREATE);
  const id = quotationId(formData);
  try {
    await saveTrip(actor, id, {
      clientName: str(formData, "clientName"),
      notes: str(formData, "notes"),
      tripType: str(formData, "tripType") as "ROUND_TOUR",
      nationality: str(formData, "nationality"),
      startDate: str(formData, "startDate"),
      endDate: str(formData, "endDate"),
      arrivalFlight: str(formData, "arrivalFlight"),
      arrivalTime: str(formData, "arrivalTime"),
      departureFlight: str(formData, "departureFlight"),
      departureTime: str(formData, "departureTime"),
      adults: intOrNull(formData, "adults") as number,
      kidAges: formData.getAll("kidAge").map((v) => Number(v)),
      infants: intOrNull(formData, "infants") ?? 0,
    });
  } catch (error) {
    return errorState(error, formData, ["kidAge"]);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  // A quotation priced on the costing sheet goes back to the sheet.
  if (str(formData, "returnTo") === "sheet") redirect(`/quotations/${id}/sheet`);
  return afterStep(formData, id, 1);
}

export async function saveDestinationsAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_CREATE);
  const id = quotationId(formData);
  try {
    const destinationIds = ids(formData, "destinationId");
    const nights = formData.getAll("nights").map((v) => Number(v));
    // blank rows (no destination chosen) are ignored
    const rows = destinationIds.map((destinationId, i) => ({ destinationId, nights: nights[i] ?? Number.NaN })).filter((r) => r.destinationId > 0);
    await saveDestinations(actor, id, {
      arrivalPointId: idOrNull(formData, "arrivalPointId"),
      departurePointId: idOrNull(formData, "departurePointId"),
      destinations: rows,
    });
  } catch (error) {
    return errorState(error, formData, ["destinationId", "nights"]);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  return afterStep(formData, id, 2);
}

export async function chooseStayAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_CREATE);
  const id = quotationId(formData);
  const position = intOrNull(formData, "position") ?? 0;
  try {
    await chooseStay(actor, id, position, {
      propertyId: intOrNull(formData, "propertyId") as number,
      roomId: intOrNull(formData, "roomId") as number,
      extraBeds: intOrNull(formData, "extraBeds") ?? 0,
      babyCot: bool(formData, "babyCot"),
      inclusionIds: ids(formData, "inclusionId"),
    });
  } catch (error) {
    return errorState(error, formData, ["inclusionId"]);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  redirect(`/quotations/${id}/plan/stay?saved=1#stay-${position}`);
}

/** The meal plan of one hotel stay (ADR 0045): set before or after the hotel is chosen; the hotels offered are priced on it. */
export async function setStayMealPlanAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_CREATE);
  const id = quotationId(formData);
  const position = intOrNull(formData, "position") ?? 0;
  try {
    await setStayMealPlan(actor, id, position, str(formData, "mealPlan"));
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  // keep what the page was showing: the stay being changed, the category and star category, a hotel search
  const kept = new URLSearchParams();
  const asked = new URLSearchParams(str(formData, "query"));
  for (const key of ["change", "cat", "for", "find", "area"]) {
    const value = asked.get(key);
    if (value) kept.set(key, value);
  }
  for (const value of asked.getAll("star")) if (["1", "2", "3", "4", "5", "nc"].includes(value)) kept.append("star", value);
  const query = kept.toString();
  redirect(`/quotations/${id}/plan/stay${query ? `?${query}` : ""}#stay-${position}`);
}

export async function removeStayAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_CREATE);
  const id = quotationId(formData);
  try {
    await removeStay(actor, id, intOrNull(formData, "position") ?? 0);
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  redirect(`/quotations/${id}/plan/stay`);
}

export async function saveMealsAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_CREATE);
  const id = quotationId(formData);
  try {
    const dates = formData.getAll("date").filter((v): v is string => typeof v === "string");
    const days: DayMealInput[] = dates.map((date) => ({
      date,
      mealPlan: str(formData, `mealPlan.${date}`),
      outsideMeals: bool(formData, `outside.${date}`),
      extraMeals: (["BREAKFAST", "LUNCH", "DINNER"] as const).filter((m) => formData.getAll(`extra.${date}`).includes(m)),
      dietary: formData
        .getAll("dietaryId")
        .map((d) => Number(d))
        .map((dietaryId) => ({ dietaryId, guests: intOrNull(formData, `diet.${date}.${dietaryId}`) ?? 0 }))
        .filter((x) => x.guests > 0),
      restaurantId: idOrNull(formData, `restaurant.${date}`),
      mealRestaurants: (["BREAKFAST", "LUNCH", "DINNER"] as const).flatMap((meal) => {
        const restaurantId = idOrNull(formData, `restaurant.${date}.${meal}`);
        return restaurantId ? [{ meal, restaurantId }] : [];
      }),
    }));
    // the arrival day charges are on the same form; the marker says the boxes were on the page, so an unticked one is removed
    const arrivalRequested = formData.has("arrivalChargesShown") ? ids(formData, "arrivalCharge") : undefined;
    await saveMeals(actor, id, days, arrivalRequested);
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  return afterStep(formData, id, 4);
}

/** Special Requests of a group of 11 or more (ADR 0049): the conference and gala dinner boxes of the Extra Meals step. */
export async function saveSpecialRequestsAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_CREATE);
  const id = quotationId(formData);
  try {
    const items: SpecialRequestInput[] = SPECIAL_EVENT_CODES.filter((code) => bool(formData, `sr.${code}.on`)).map((event) => ({
      event,
      date: str(formData, `sr.${event}.date`),
      venue: str(formData, `sr.${event}.venue`) === "RESTAURANT" ? "RESTAURANT" : "HOTEL",
      // "A different hotel" names the hotel; the hotel where the group sleeps names none
      propertyId: str(formData, `sr.${event}.venue`) === "OTHER_HOTEL" ? idOrNull(formData, `sr.${event}.hotel`) : null,
      restaurantId: idOrNull(formData, `sr.${event}.restaurant`),
      addOnIds: ids(formData, `sr.${event}.addon`),
    }));
    await saveSpecialRequests(actor, id, items);
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  redirect(`/quotations/${id}/plan/meals?saved=1#special-requests`);
}

export async function saveTransportAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_CREATE);
  const id = quotationId(formData);
  try {
    const guide = str(formData, "guideType");
    await saveTransport(actor, id, {
      vehicleTypeId: idOrNull(formData, "vehicleTypeId"),
      guideType: guide === "DRIVER" || guide === "CHAUFFEUR" || guide === "NATIONAL" ? guide : null,
      legKm: [...formData.keys()]
        .filter((k) => k.startsWith("leg."))
        .map((k) => ({ key: k.slice(4), km: numOrNull(formData, k), token: str(formData, `legtoken.${k.slice(4)}`) }))
        .filter((l): l is { key: string; km: number; token: string } => l.km !== null && !Number.isNaN(l.km)),
    });
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  return afterStep(formData, id, 6);
}

export async function addTransportCostAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_MISC_COSTS);
  const id = quotationId(formData);
  try {
    let amountCents: number;
    try {
      amountCents = parseUsd(str(formData, "amount"));
    } catch {
      return { message: "Enter an amount such as 25.00.", fieldErrors: { amount: "Enter an amount such as 25.00" }, values: { kind: str(formData, "kind"), label: str(formData, "label"), amount: str(formData, "amount") } };
    }
    await addTransportCost(actor, id, { kind: str(formData, "kind") as "OTHER", label: str(formData, "label"), amountCents });
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  return OK("Added.");
}

/** The toll for a journey on the expressways, for the Tolls expense of the driver costs: the reviewer only (ADR 0056). Nothing is saved; the Manager adds the expense. */
export async function quoteTollAction(input: { quotationId: number; journeys: { entrance: string; exit: string; back: boolean }[]; category: number | null }): Promise<{ quote: TollQuote } | { error: string }> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_MISC_COSTS);
  try {
    return { quote: await quoteExpresswayToll(actor, Number(input.quotationId), { journeys: (Array.isArray(input.journeys) ? input.journeys : []).map((j) => ({ entrance: String(j?.entrance ?? ""), exit: String(j?.exit ?? ""), back: j?.back === true })), category: input.category === null ? null : Number(input.category) }) };
  } catch (error) {
    if (isDomainError(error)) return { error: error.message };
    throw error;
  }
}

/** The extra touring distance on each day of the trip: the reviewer only (ADR 0026). */
export async function setDayExtraKmAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_MISC_COSTS);
  const id = quotationId(formData);
  try {
    await setDayExtraKm(
      actor,
      id,
      [...formData.keys()]
        .filter((k) => k.startsWith("xkm."))
        .map((k) => ({ date: k.slice(4), km: numOrNull(formData, k) }))
        .filter((l): l is { date: string; km: number } => l.km !== null && !Number.isNaN(l.km)),
    );
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  return OK("Saved. The extra distance is in the total mileage and the price.");
}

export async function removeTransportCostAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_MISC_COSTS);
  const id = quotationId(formData);
  try {
    await removeTransportCost(actor, id, str(formData, "costId"));
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  return OK("Removed.");
}

export async function addActivityAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_CREATE);
  const id = quotationId(formData);
  try {
    const choice = str(formData, "target"); // "a:12" attraction, "p:3" package
    const [kind, rawId] = choice.split(":");
    const targetId = Number(rawId);
    if (!choice || !Number.isInteger(targetId)) return { message: "Choose what to add.", fieldErrors: { target: "Choose one" }, values: { date: str(formData, "date") } };
    const tuk = str(formData, "tukTuk");
    await addActivity(actor, id, {
      date: str(formData, "date"),
      attractionId: kind === "a" ? targetId : null,
      packageId: kind === "p" ? targetId : null,
      tukTuk: tuk === "TUK_TUK" || tuk === "WALK" ? tuk : null,
    });
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  return OK("Added.");
}

/** Tick a city tour on a day (ADR 0014): its default stops come with it, the Agent also ticks any on-request stops. */
export async function addCityTourAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_CREATE);
  const id = quotationId(formData);
  try {
    await addCityTour(actor, id, { date: str(formData, "date"), cityTourId: Number(str(formData, "cityTourId")), stopIds: formData.getAll("stopIds").map(Number).filter((n) => Number.isInteger(n) && n > 0) });
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  return OK("City tour added.");
}

/** Change which on-request stops of a ticked city tour are on it. */
export async function setCityTourStopsAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_CREATE);
  const id = quotationId(formData);
  try {
    await setCityTourStops(actor, id, str(formData, "activityId"), formData.getAll("stopIds").map(Number).filter((n) => Number.isInteger(n) && n > 0));
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  return OK("Stops saved.");
}

/** The Agent's own wording of a city tour's mini itinerary for this quotation: fields text:intro, text:closing and text:<stop id>. */
export async function setCityTourTextsAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_CREATE);
  const id = quotationId(formData);
  const texts: Record<string, string> = {};
  for (const [name, value] of formData.entries()) if (name.startsWith("text:") && typeof value === "string") texts[name.slice(5)] = value;
  try {
    await setCityTourTexts(actor, id, str(formData, "activityId"), texts);
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  return OK("Wording saved.");
}

export async function removeActivityAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_CREATE);
  const id = quotationId(formData);
  try {
    await removeActivity(actor, id, str(formData, "activityId"));
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  return OK("Removed.");
}

export async function setTukTukAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_CREATE);
  const id = quotationId(formData);
  try {
    const choice = str(formData, "tukTuk");
    await setTukTuk(actor, id, str(formData, "activityId"), choice === "TUK_TUK" ? "TUK_TUK" : "WALK");
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  return OK("Saved.");
}

export async function saveDayNoteAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_CREATE);
  const id = quotationId(formData);
  try {
    await saveDayNote(actor, id, str(formData, "date"), str(formData, "note"));
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  return OK("Note saved.");
}

export async function continueFromActivitiesAction(formData: FormData): Promise<void> {
  await requirePermission(PERMISSIONS.QUOTATION_CREATE);
  redirect(`/quotations/${quotationId(formData)}`);
}

// ---------------------------------------------------------------------------------------------------------------------
// Step 7: pricing and the workflow
// ---------------------------------------------------------------------------------------------------------------------

export async function savePricingAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_CREATE);
  const id = quotationId(formData);
  try {
    await savePricing(actor, id, { markupPercent: numOrNull(formData, "markupPercent") ?? Number.NaN, promotionId: idOrNull(formData, "promotionId") });
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  return OK("Saved. The quotation below shows the new prices.");
}

async function workflow(formData: FormData, run: (actor: Awaited<ReturnType<typeof requireUser>>, id: number) => Promise<void>, done: string): Promise<FormState> {
  const actor = await requireUser();
  const id = quotationId(formData);
  try {
    await run(actor, id);
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  revalidatePath("/quotations");
  notifySoon(); // an approval or a return tells the Agent (FR-13.1); a no-op when nothing was published
  return OK(done);
}

export async function submitAction(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.QUOTATION_CREATE);
  return workflow(formData, (actor, id) => submitForReview(actor, id), "Sent to your Manager for review.");
}

export async function finalizeAction(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.QUOTATION_CREATE);
  return workflow(formData, (actor, id) => finalizeQuotation(actor, id), "The quotation is finalized: the price and itinerary are now locked.");
}

/** ADR 0027: after the reviewer's approval the Agent gives the final confirmation that the client accepted; the Manager then converts it to a reservation. */
export async function agentConfirmAction(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.QUOTATION_CREATE);
  // ADR 0035: the flights come with the confirmation (the form has none for Accommodation Only).
  const flights = formData.has("arrivalTime") ? { arrivalFlight: str(formData, "arrivalFlight"), arrivalTime: str(formData, "arrivalTime"), departureFlight: str(formData, "departureFlight"), departureTime: str(formData, "departureTime") } : undefined;
  // ADR 0059: so do the guest details, which the Manager checks when converting
  return workflow(formData, (actor, id) => agentConfirm(actor, id, flights, guestsFrom(formData)), "Confirmed and sent. Your Manager now converts it to a reservation; the office then allocates the vehicle and driver and books the hotels.");
}

export async function withdrawAction(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.QUOTATION_CREATE);
  return workflow(formData, (actor, id) => withdrawSubmission(actor, id), "Taken back. You can change it again.");
}

export async function approveAction(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.QUOTATION_REVIEW);
  return workflow(formData, (actor, id) => approveQuotation(actor, id, str(formData, "comment")), "Approved (H/O confirmed). The price and itinerary are locked. The Agent confirms once the client accepts.");
}

export async function returnAction(_previous: FormState, formData: FormData): Promise<FormState> {
  await requirePermission(PERMISSIONS.QUOTATION_REVIEW);
  return workflow(formData, (actor, id) => returnToAgent(actor, id, str(formData, "comment")), "Returned to the Agent with your comments.");
}

export async function cancelAction(_previous: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  return workflow(formData, (actor, id) => cancelQuotation(actor, id, str(formData, "reason")), "The quotation is cancelled.");
}

// ---------------------------------------------------------------------------------------------------------------------
// Costs added by the Manager during review (FR-18, FR-6.6)
// ---------------------------------------------------------------------------------------------------------------------

export async function addMiscCostAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_MISC_COSTS);
  const id = quotationId(formData);
  try {
    await addMiscCost(actor, id, {
      miscTypeId: 0, // the Manager adds a Miscellaneous cost of their own; the configured types are not offered (ADR 0058)
      quantity: numOrNull(formData, "quantity") ?? Number.NaN,
      amountUsd: str(formData, "amountUsd"),
      note: str(formData, "note"),
      label: str(formData, "label"),
    });
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  return OK("Added to the quotation.");
}

/** The Manager takes default distances off one quotation, or puts them back (ADR 0051). The boxes ticked are the ones that stay. */
export async function setDefaultDistancesAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_MISC_COSTS);
  const id = quotationId(formData);
  try {
    const all = ids(formData, "allDistance");
    const kept = new Set(ids(formData, "keepDistance"));
    await setDefaultDistancesRemoved(actor, id, all.filter((d) => !kept.has(d)));
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  return OK("Saved. The distances are in the mileage and the price.");
}

export async function setExtraKmAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_MISC_COSTS);
  const id = quotationId(formData);
  try {
    await setManagerExtraKm(actor, id, { km: numOrNull(formData, "km"), note: str(formData, "note") });
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  return OK("Saved. The extra distance is in the total mileage and the price.");
}

export async function addGuideAccommodationAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_MISC_COSTS);
  const id = quotationId(formData);
  try {
    await addGuideAccommodation(actor, id, {
      destinationId: intOrNull(formData, "destinationId") ?? 0,
      nights: numOrNull(formData, "nights") ?? Number.NaN,
      amountUsd: str(formData, "amountUsd"),
    });
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  return OK("Guide accommodation added.");
}

/** ADR 0073: the Manager applies (or removes) a special offer while reviewing; an Agent does not choose one and does not see the discount. */
export async function setReviewPromotionAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_MISC_COSTS);
  const id = quotationId(formData);
  try {
    await setReviewPromotion(actor, id, intOrNull(formData, "promotionId"));
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  return OK("Saved.");
}

export async function removeMiscCostAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_MISC_COSTS);
  const id = quotationId(formData);
  try {
    await removeMiscCost(actor, id, intOrNull(formData, "costId") ?? 0);
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(`/quotations/${id}`, "layout");
  return OK("Removed.");
}
