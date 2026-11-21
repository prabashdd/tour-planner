"use server";

import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { setContractStatus } from "@/modules/masterdata/server";
import { text, toFormState, type FormState } from "@/lib/form-state";

/** Activate a draft contract (so it is quoted from) or end an active one. */
export async function setContractStatusAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.MASTERDATA_WRITE);
  const status = text(formData, "status");
  const contractId = Number(text(formData, "contractId"));
  if (!Number.isInteger(contractId) || (status !== "ACTIVE" && status !== "ENDED")) return { ok: false, message: "That request was not understood." };
  try {
    await setContractStatus(actor.id, contractId, status);
    revalidatePath(`/admin/master-data/hotels/${text(formData, "propertyId")}`);
    return { ok: true, message: status === "ACTIVE" ? "Contract activated." : "Contract ended." };
  } catch (error) {
    return toFormState(error, formData);
  }
}
