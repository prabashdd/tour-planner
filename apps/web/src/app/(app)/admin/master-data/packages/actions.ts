"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { deletePackage, savePackage } from "@/modules/masterdata/server";
import { isDomainError } from "@/modules/shared";
import { errorState, idOrNull, ids, str } from "@/lib/form-data";
import type { FormState } from "@/lib/form-state";

export async function savePackageAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  const id = idOrNull(formData);
  try {
    await savePackage(actor.id, id, { name: str(formData, "name"), attractionIds: ids(formData, "attractionIds") });
  } catch (error) {
    return errorState(error, formData, ["attractionIds"]);
  }
  revalidatePath("/admin/master-data/packages");
  redirect("/admin/master-data/packages?saved=1");
}

export async function deletePackageAction(formData: FormData): Promise<void> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  const id = idOrNull(formData);
  if (id === null) return;
  try {
    await deletePackage(actor.id, id);
  } catch (error) {
    if (!isDomainError(error)) throw error;
  }
  revalidatePath("/admin/master-data/packages");
  redirect("/admin/master-data/packages?saved=1");
}
