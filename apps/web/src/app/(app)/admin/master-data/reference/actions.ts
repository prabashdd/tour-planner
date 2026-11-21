"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { saveInclusionType, saveNationality, saveSeason } from "@/modules/masterdata/server";
import { bool, errorState, idOrNull, str } from "@/lib/form-data";
import type { FormState } from "@/lib/form-state";

const BASE = "/admin/master-data/reference";
const done = (): never => {
  revalidatePath(BASE);
  redirect(`${BASE}?saved=1`);
};

export async function saveNationalityAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  try {
    await saveNationality(actor.id, {
      code: str(formData, "code"),
      name: str(formData, "name"),
      feeClass: str(formData, "feeClass") as "LOCAL" | "SAARC" | "FOREIGN",
      market: str(formData, "market"),
      active: bool(formData, "active"),
    });
  } catch (error) {
    return errorState(error, formData);
  }
  return done();
}

export async function saveSeasonAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  try {
    await saveSeason(actor.id, idOrNull(formData), { name: str(formData, "name"), startMd: str(formData, "startMd"), endMd: str(formData, "endMd") });
  } catch (error) {
    return errorState(error, formData);
  }
  return done();
}

export async function saveInclusionTypeAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  try {
    await saveInclusionType(actor.id, idOrNull(formData), { name: str(formData, "name"), description: str(formData, "description") });
  } catch (error) {
    return errorState(error, formData);
  }
  return done();
}
