"use server";

import { redirect } from "next/navigation";
import { register } from "@/modules/identity/server";
import { formValues, optionalText, text, toFormState, type FormState } from "@/lib/form-state";

const NEW_COMPANY = "__new__";

// The module names new-company fields "company.name" etc.; the form calls them companyName etc.
const COMPANY_FIELD: Record<string, string> = {
  "company.name": "companyName",
  "company.address": "companyAddress",
  "company.registrationNumber": "companyRegistrationNumber",
  "company.phone": "companyPhone",
  "company.email": "companyEmail",
};

export async function registerAction(_previous: FormState, formData: FormData): Promise<FormState> {
  // @public-action: self-registration; the new account stays unverified until Head Office approves it.
  const fieldErrors: Record<string, string> = {};
  if (text(formData, "password") !== text(formData, "confirmPassword")) fieldErrors.confirmPassword = "The two passwords do not match.";
  if (formData.get("acceptTerms") !== "on") fieldErrors.acceptTerms = "Please confirm to continue.";
  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, message: "Please correct the highlighted fields.", fieldErrors, values: formValues(formData, ["password", "confirmPassword"]) };
  }

  const choice = text(formData, "companyChoice");
  try {
    await register({
      firstName: text(formData, "firstName"),
      lastName: text(formData, "lastName"),
      username: text(formData, "username"),
      email: text(formData, "email"),
      phone: optionalText(formData, "phone"),
      password: text(formData, "password"),
      companyId: choice && choice !== NEW_COMPANY ? choice : undefined,
      company:
        choice === NEW_COMPANY
          ? {
              name: text(formData, "companyName"),
              address: optionalText(formData, "companyAddress"),
              registrationNumber: optionalText(formData, "companyRegistrationNumber"),
              phone: optionalText(formData, "companyPhone"),
              email: optionalText(formData, "companyEmail"),
            }
          : undefined,
    });
  } catch (error) {
    const state = toFormState(error, formData);
    if (state.fieldErrors) {
      state.fieldErrors = Object.fromEntries(Object.entries(state.fieldErrors).map(([k, v]) => [COMPANY_FIELD[k] ?? (k === "companyId" ? "company" : k), v]));
    }
    return state;
  }
  redirect("/login?registered=1");
}
