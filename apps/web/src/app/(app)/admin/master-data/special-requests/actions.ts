"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { SPECIAL_EVENT_CODES } from "@/modules/masterdata";
import { deleteSpecialRate, saveSpecialItem, saveSpecialRate, type SpecialItemInput, type SpecialRateInput } from "@/modules/masterdata/server";
import { bool, errorState, idOrNull, intOrNull, str } from "@/lib/form-data";
import type { FormState } from "@/lib/form-state";

const BASE = "/admin/master-data/special-requests";

/** Where to go after saving a rate: the hotel's own page when the form came from there (ADR 0061), else the Special requests page. Only paths inside Master data are accepted. */
function afterRate(formData: FormData): string {
  const back = str(formData, "returnTo");
  const hotelPage = "/admin/master-data/hotels/";
  if (back.startsWith(hotelPage) && Number.isInteger(Number(back.slice(hotelPage.length))) && Number(back.slice(hotelPage.length)) > 0) return `${back}?saved=1#special-requests`;
  return `${BASE}?saved=1#rates`;
}

export async function saveSpecialItemAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  try {
    const events = formData.getAll("events").filter((v): v is SpecialItemInput["events"][number] => SPECIAL_EVENT_CODES.some((c) => c === v));
    await saveSpecialItem(actor.id, idOrNull(formData), {
      name: str(formData, "name"),
      kind: str(formData, "kind") as SpecialItemInput["kind"],
      events,
      sort: intOrNull(formData, "sort") ?? 0,
      active: bool(formData, "active"),
    });
  } catch (error) {
    return errorState(error, formData, ["events"]);
  }
  revalidatePath(BASE);
  redirect(`${BASE}?saved=1`);
}

export async function saveSpecialRateAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  try {
    await saveSpecialRate(actor.id, idOrNull(formData), {
      eventCode: str(formData, "eventCode") as SpecialRateInput["eventCode"],
      itemId: intOrNull(formData, "itemId"),
      venue: str(formData, "venue") as SpecialRateInput["venue"],
      venueId: intOrNull(formData, "venueId") as number,
      per: str(formData, "per") as SpecialRateInput["per"],
      amount: str(formData, "amount"),
    });
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(BASE);
  revalidatePath("/admin/master-data/hotels", "layout");
  redirect(afterRate(formData));
}

export async function deleteSpecialRateAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  try {
    await deleteSpecialRate(actor.id, idOrNull(formData) as number);
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(BASE);
  revalidatePath("/admin/master-data/hotels", "layout");
  redirect(afterRate(formData));
}
