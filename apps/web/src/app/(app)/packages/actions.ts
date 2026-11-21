"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import { applyPackage, deletePackage, savePackage } from "@/modules/quotation/server";
import { text, toFormState, type FormState } from "@/lib/form-state";

function failed(error: unknown, fd: FormData): FormState {
  const state = toFormState(error, fd);
  const details = state.fieldErrors ? Object.values(state.fieldErrors).join(". ") : "";
  return details && !state.message?.includes(details) ? { ...state, message: `${state.message ?? ""} ${details}.`.trim() } : state;
}

/** FR-15.1: from a completed quotation. */
export async function savePackageAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.PACKAGES_MANAGE);
  try {
    await savePackage(actor, Number(text(formData, "quotationId")), { name: text(formData, "name"), description: text(formData, "description"), shared: text(formData, "shared") === "on" });
  } catch (error) {
    return failed(error, formData);
  }
  revalidatePath("/packages");
  return { ok: true, message: "Saved to My Packages." };
}

/** FR-15.2: a new Draft from a package, then on to the first step to enter the client's details. */
export async function applyPackageAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.QUOTATION_CREATE);
  let id: number;
  try {
    id = (await applyPackage(actor, Number(text(formData, "packageId")), text(formData, "startDate"))).id;
  } catch (error) {
    return failed(error, formData);
  }
  redirect(`/quotations/${id}/plan/trip`);
}

export async function deletePackageAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.PACKAGES_MANAGE);
  try {
    await deletePackage(actor, Number(text(formData, "packageId")));
  } catch (error) {
    return failed(error, formData);
  }
  revalidatePath("/packages");
  return { ok: true, message: "Package removed." };
}
