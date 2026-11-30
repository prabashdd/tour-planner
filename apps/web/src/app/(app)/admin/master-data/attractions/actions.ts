"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { createAttraction, updateAttraction } from "@/modules/masterdata/server";
import { bool, errorState, idOrNull, intOrNull, str } from "@/lib/form-data";
import type { FormState } from "@/lib/form-state";

export async function saveAttractionAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  const id = idOrNull(formData);
  try {
    const method = str(formData, "pricingMethod");
    const input = {
      destinationId: intOrNull(formData, "destinationId") as number,
      name: str(formData, "name"),
      pricingMethod: method as "PER_PERSON" | "FIXED_GROUP",
      isSafari: bool(formData, "isSafari"),
      jeepCapacity: intOrNull(formData, "jeepCapacity"),
      fixedGroupSize: intOrNull(formData, "fixedGroupSize"),
      tukTuk: bool(formData, "tukTuk"),
      noTukTuk: bool(formData, "noTukTuk"),
      visitMinutes: intOrNull(formData, "visitMinutes") as number,
      active: bool(formData, "active"),
    };
    if (id === null) await createAttraction(actor.id, input);
    else await updateAttraction(actor.id, id, input);
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath("/admin/master-data/attractions");
  redirect("/admin/master-data/attractions?saved=1");
}
