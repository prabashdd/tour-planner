"use server";

import { redirect } from "next/navigation";
import { createCompany, requirePermission, updateCompany, verifyCompany } from "@/modules/identity/server";
import { PERMISSIONS } from "@/modules/identity";
import { optionalText, text, toFormState, type FormState } from "@/lib/form-state";

function companyInput(formData: FormData) {
  return {
    name: text(formData, "name"),
    address: optionalText(formData, "address"),
    registrationNumber: optionalText(formData, "registrationNumber"),
    phone: optionalText(formData, "phone"),
    email: optionalText(formData, "email"),
  };
}

export async function createCompanyAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.COMPANIES_MANAGE);
  let id: string;
  try {
    id = (await createCompany(actor, companyInput(formData))).id;
  } catch (error) {
    return toFormState(error, formData);
  }
  redirect(`/admin/companies/${id}`);
}

export async function updateCompanyAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.COMPANIES_MANAGE);
  try {
    await updateCompany(actor, text(formData, "id"), companyInput(formData));
  } catch (error) {
    return toFormState(error, formData);
  }
  return { ok: true, message: "The company was saved." };
}

export async function verifyCompanyAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.COMPANIES_MANAGE);
  try {
    await verifyCompany(actor, text(formData, "id"));
  } catch (error) {
    return toFormState(error);
  }
  return { ok: true, message: "The company is verified. Its agents can sign in once they are verified too." };
}
