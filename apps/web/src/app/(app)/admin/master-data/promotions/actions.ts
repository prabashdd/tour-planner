"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { savePromotion } from "@/modules/masterdata/server";
import { bool, errorState, idOrNull, intOrNull, str } from "@/lib/form-data";
import type { FormState } from "@/lib/form-state";

export async function savePromotionAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  const id = idOrNull(formData);
  try {
    await savePromotion(actor.id, id, {
      name: str(formData, "name"),
      type: str(formData, "type") as "PERCENTAGE" | "FIXED_AMOUNT" | "COMPLIMENTARY",
      description: str(formData, "description"),
      validFrom: str(formData, "validFrom"),
      validTo: str(formData, "validTo"),
      minGroupSize: intOrNull(formData, "minGroupSize"),
      destinationId: intOrNull(formData, "destinationId"),
      seasonId: intOrNull(formData, "seasonId"),
      active: bool(formData, "active"),
      value: str(formData, "value"),
    });
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath("/admin/master-data/promotions");
  redirect("/admin/master-data/promotions?saved=1");
}
