"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { createDestination, updateDestination } from "@/modules/masterdata/server";
import { bool, errorState, idOrNull, str } from "@/lib/form-data";
import type { FormState } from "@/lib/form-state";

export async function saveDestinationAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  const id = idOrNull(formData);
  try {
    const input = { name: str(formData, "name"), region: str(formData, "region"), active: bool(formData, "active"), cityTourAvailable: bool(formData, "cityTourAvailable"), latitude: str(formData, "latitude"), longitude: str(formData, "longitude") };
    if (id === null) await createDestination(actor.id, input);
    else await updateDestination(actor.id, id, input);
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath("/admin/master-data/destinations");
  redirect("/admin/master-data/destinations?saved=1");
}
