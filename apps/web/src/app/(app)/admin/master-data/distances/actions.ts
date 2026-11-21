"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { deleteDistance, setRoadDistance } from "@/modules/masterdata/server";
import { isDomainError } from "@/modules/shared";
import { errorState, intOrNull, numOrNull, str } from "@/lib/form-data";
import type { FormState } from "@/lib/form-state";

/** Enter or correct the hand-entered road distance for a pair of places (it wins over the computed one). */
export async function setRoadDistanceAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  try {
    await setRoadDistance(actor.id, {
      fromId: intOrNull(formData, "fromId") as number,
      toId: intOrNull(formData, "toId") as number,
      km: numOrNull(formData, "km") as number,
      minutes: intOrNull(formData, "minutes"),
    });
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath("/admin/master-data/distances");
  redirect(`/admin/master-data/distances?from=${str(formData, "fromId")}&to=${str(formData, "toId")}&saved=1`);
}

export async function deleteDistanceAction(formData: FormData): Promise<void> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  const id = intOrNull(formData, "id");
  if (id === null || Number.isNaN(id)) return;
  try {
    await deleteDistance(actor.id, id);
  } catch (error) {
    if (!isDomainError(error)) throw error; // a computed row or one already gone: the refreshed list shows the truth
  }
  revalidatePath("/admin/master-data/distances");
  redirect(`/admin/master-data/distances?${str(formData, "back")}`);
}
