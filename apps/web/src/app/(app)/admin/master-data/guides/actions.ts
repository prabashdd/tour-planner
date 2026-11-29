"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { createLanguage, saveGuide, saveGuideCost } from "@/modules/masterdata/server";
import { bool, errorState, idOrNull, ids, str } from "@/lib/form-data";
import type { FormState } from "@/lib/form-state";

const BASE = "/admin/master-data/guides";

export async function saveGuideAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  try {
    await saveGuide(actor.id, idOrNull(formData), {
      guideNo: str(formData, "guideNo"),
      name: str(formData, "name"),
      phone: str(formData, "phone"),
      email: str(formData, "email"),
      town: str(formData, "town"),
      languageIds: ids(formData, "languageIds"),
      active: bool(formData, "active"),
    });
  } catch (error) {
    return errorState(error, formData, ["languageIds"]);
  }
  revalidatePath(BASE);
  redirect(`${BASE}?saved=1`);
}

export async function addLanguageAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  try {
    await createLanguage(actor.id, { name: str(formData, "name") });
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath(BASE);
  redirect(`${BASE}?saved=1`);
}

/** Change one row of the guide cost scheme (ADR 0052). */
export async function saveGuideCostAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  try {
    await saveGuideCost(actor.id, idOrNull(formData) as number, {
      amountLkr: str(formData, "amountLkr"),
      // only an accommodation row has the box: a fee row leaves the rule as it is
      onlyIfHotelLacks: str(formData, "kind") === "ACCOMMODATION" ? bool(formData, "onlyIfHotelLacks") : undefined,
      active: bool(formData, "active"),
    });
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath("/admin/master-data/guides");
  redirect("/admin/master-data/guides?saved=1#guide-costs");
}
