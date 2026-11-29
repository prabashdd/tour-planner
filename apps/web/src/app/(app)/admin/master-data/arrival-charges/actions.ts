"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { saveArrivalCharge } from "@/modules/masterdata/server";
import { bool, errorState, idOrNull, intOrNull, str } from "@/lib/form-data";
import type { FormState } from "@/lib/form-state";

const BASE = "/admin/master-data/arrival-charges";

export async function saveArrivalChargeAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  try {
    await saveArrivalCharge(actor.id, idOrNull(formData), {
      name: str(formData, "name"),
      mandatory: str(formData, "kind") === "MANDATORY",
      price: str(formData, "price"),
      sort: intOrNull(formData, "sort") ?? 0,
      active: bool(formData, "active"),
    });
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(BASE);
  redirect(`${BASE}?saved=1`);
}
