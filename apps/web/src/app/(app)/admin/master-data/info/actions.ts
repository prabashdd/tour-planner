"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { deleteInfoArticle, saveInfoArticle, type InfoCategory } from "@/modules/masterdata/server";
import { isDomainError } from "@/modules/shared";
import { bool, errorState, idOrNull, intOrNull, str } from "@/lib/form-data";
import type { FormState } from "@/lib/form-state";

export async function saveInfoAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  const id = idOrNull(formData);
  try {
    await saveInfoArticle(actor.id, id, {
      category: str(formData, "category") as InfoCategory,
      destinationId: intOrNull(formData, "destinationId"),
      title: str(formData, "title"),
      body: str(formData, "body"),
      published: bool(formData, "published"),
    });
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath("/admin/master-data/info");
  redirect("/admin/master-data/info?saved=1");
}

export async function deleteInfoAction(formData: FormData): Promise<void> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  const id = idOrNull(formData);
  if (id === null) return;
  try {
    await deleteInfoArticle(actor.id, id);
  } catch (error) {
    if (!isDomainError(error)) throw error;
  }
  revalidatePath("/admin/master-data/info");
  redirect("/admin/master-data/info?saved=1");
}
