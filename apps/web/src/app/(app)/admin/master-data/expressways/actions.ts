"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { deleteExpresswayTrip, saveExpressway, saveExpresswayCategory, saveExpresswayTrip, setExpresswayTripsVerified } from "@/modules/masterdata/server";
import { bool, errorState, idOrNull, str } from "@/lib/form-data";
import type { FormState } from "@/lib/form-state";

const BASE = "/admin/master-data/expressways";

export async function saveExpresswayAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  try {
    await saveExpressway(actor.id, idOrNull(formData), {
      code: str(formData, "code"),
      name: str(formData, "name"),
      lengthKm: str(formData, "lengthKm"),
      northernEnd: str(formData, "northernEnd"),
      southernEnd: str(formData, "southernEnd"),
      active: bool(formData, "active"),
    });
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(BASE);
  redirect(`${BASE}?saved=1`);
}

export async function saveExpresswayCategoryAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  try {
    await saveExpresswayCategory(actor.id, idOrNull(formData) as number, { name: str(formData, "name"), description: str(formData, "description") });
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(BASE);
  redirect(`${BASE}?saved=1`);
}

export async function saveExpresswayTripAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  try {
    await saveExpresswayTrip(actor.id, idOrNull(formData), {
      entrance: str(formData, "entrance"),
      exit: str(formData, "exit"),
      distanceKm: str(formData, "distanceKm"),
      travelMinutes: str(formData, "travelMinutes"),
      fee1: str(formData, "fee1"),
      fee2: str(formData, "fee2"),
      fee3: str(formData, "fee3"),
      source: str(formData, "source"),
      retrievedOn: str(formData, "retrievedOn"),
      verified: bool(formData, "verified"),
    });
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(BASE);
  redirect(`${BASE}?saved=1#tolls`);
}

export async function deleteExpresswayTripAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  try {
    await deleteExpresswayTrip(actor.id, idOrNull(formData) as number);
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(BASE);
  redirect(`${BASE}?saved=1#tolls`);
}

/** Mark every journey of one entrance and/or exit as checked against the gazette (or take the mark off). */
export async function markTripsCheckedAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  let changed: number;
  try {
    changed = await setExpresswayTripsVerified(actor.id, { entrance: str(formData, "entrance") || undefined, exit: str(formData, "exit") || undefined }, str(formData, "mode") === "check", str(formData, "source"));
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(BASE);
  return { ok: true, message: changed ? `${changed} journeys updated.` : "Nothing to change: they were already marked that way." };
}
