"use server";

import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { setTeamPolicy } from "@/modules/quotation/server";
import { errorState, numOrNull, str } from "@/lib/form-data";
import type { FormState } from "@/lib/form-state";

export async function saveTeamPolicyAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  try {
    const mode = str(formData, "mode");
    await setTeamPolicy(actor, str(formData, "managerId"), {
      mode: mode === "ALWAYS" || mode === "NEVER" ? mode : "RULE",
      thresholdPercent: numOrNull(formData, "thresholdPercent"),
    });
  } catch (error) {
    return errorState(error, formData);
  }
  revalidatePath("/admin/review-policy");
  return { ok: true, message: "Saved." };
}
