"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { saveRestaurant, type RestaurantInput } from "@/modules/masterdata/server";
import { bool, errorState, idOrNull, ids, intOrNull, str } from "@/lib/form-data";
import type { FormState } from "@/lib/form-state";

export async function saveRestaurantAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  const id = idOrNull(formData);
  try {
    await saveRestaurant(actor.id, id, {
      name: str(formData, "name"),
      destinationId: intOrNull(formData, "destinationId") as number,
      category: (str(formData, "category") || null) as RestaurantInput["category"],
      closedDays: ids(formData, "closedDays"),
      dietaryIds: ids(formData, "dietaryIds"),
      active: bool(formData, "active"),
    });
  } catch (error) {
    return errorState(error, formData, ["closedDays", "dietaryIds"]);
  }
  revalidatePath("/admin/master-data/restaurants");
  redirect("/admin/master-data/restaurants?saved=1");
}
