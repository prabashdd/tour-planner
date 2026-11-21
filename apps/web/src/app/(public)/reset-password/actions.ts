"use server";

import { redirect } from "next/navigation";
import { completePasswordReset } from "@/modules/identity/server";
import { text, toFormState, type FormState } from "@/lib/form-state";

export async function resetPasswordAction(_previous: FormState, formData: FormData): Promise<FormState> {
  // @public-action: the emailed single-use token is the credential here.
  if (text(formData, "password") !== text(formData, "confirmPassword")) {
    return { ok: false, message: "Please correct the highlighted fields.", fieldErrors: { confirmPassword: "The two passwords do not match." } };
  }
  try {
    await completePasswordReset(text(formData, "token"), text(formData, "password"));
  } catch (error) {
    return toFormState(error);
  }
  redirect("/login?reset=1");
}
