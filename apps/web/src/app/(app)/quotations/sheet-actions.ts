"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import {
  attractionFee,
  attractionList,
  distanceBetween,
  hotelChoices,
  hotelRates,
  saveCostingSheet,
  setPricingBasis,
  startSheetQuotation,
  vehicleOption,
  type HotelChoice,
} from "@/modules/quotation/server";
import type { EntranceLine, SheetVehicle } from "@/modules/quotation";
import { isDomainError } from "@/modules/shared";

/** What a call from the sheet returns: the answer, or a message a person can act on. */
export type Answer<T> = { ok: true; value: T } | { ok: false; message: string };

async function answer<T>(run: () => Promise<T>): Promise<Answer<T>> {
  try {
    return { ok: true, value: await run() };
  } catch (error) {
    if (isDomainError(error)) return { ok: false, message: error.message };
    throw error;
  }
}

/** A Manager starts a quotation in the costing sheet; the trip details come first, then the sheet. */
export async function startSheetAction(formData: FormData): Promise<void> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_COSTING_SHEET);
  const companyId = formData.get("companyId");
  let id: number;
  try {
    id = (await startSheetQuotation(actor, typeof companyId === "string" && companyId ? companyId : null)).id;
  } catch (error) {
    if (isDomainError(error) && error.fieldErrors?.companyId) redirect("/plan-tour?company=needed"); // ADR 0068
    throw error;
  }
  redirect(`/quotations/${id}/plan/trip`);
}

/** Autosave: the whole sheet, validated and priced on the server. Returns the total the server arrived at. */
export async function saveSheetAction(id: number, sheet: unknown): Promise<Answer<{ totalCents: number | null }>> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_COSTING_SHEET);
  return answer(async () => {
    const saved = await saveCostingSheet(actor, id, sheet);
    return { totalCents: saved.totalCents };
  });
}

export async function switchPricingBasisAction(id: number, basis: "PLAN" | "SHEET"): Promise<Answer<null>> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_COSTING_SHEET);
  const result = await answer(async () => {
    await setPricingBasis(actor, id, basis);
    return null;
  });
  if (result.ok) revalidatePath(`/quotations/${id}`, "layout");
  return result;
}

export async function hotelChoicesAction(input: { destinationId: number; date: string; mealPlan: string; nationality: string | null }): Promise<Answer<HotelChoice[]>> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_COSTING_SHEET);
  return answer(() => hotelChoices(actor, input));
}

export async function hotelRatesAction(input: { roomId: number; date: string; mealPlan: string; nationality: string | null; childAges?: number[] }): Promise<Answer<{ sgl: number; dbl: number; tpl: number; child: number; notes: string[] }>> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_COSTING_SHEET);
  return answer(() => hotelRates(actor, input));
}

export async function distanceAction(fromId: number, toId: number): Promise<Answer<{ km: number; minutes: number | null } | null>> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_COSTING_SHEET);
  return answer(() => distanceBetween(actor, fromId, toId));
}

export async function vehicleOptionAction(input: { vehicleTypeId: number; date: string; persons: number }): Promise<Answer<SheetVehicle>> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_COSTING_SHEET);
  return answer(() => vehicleOption(actor, input));
}

export async function attractionListAction(destinationId: number): Promise<Answer<{ id: number; name: string }[]>> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_COSTING_SHEET);
  return answer(() => attractionList(actor, destinationId));
}

export async function attractionFeeAction(input: { attractionId: number; nationality: string | null; date: string; persons: number }): Promise<Answer<EntranceLine>> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_COSTING_SHEET);
  return answer(() => attractionFee(actor, input));
}
