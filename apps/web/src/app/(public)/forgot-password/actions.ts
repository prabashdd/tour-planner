"use server";

import { forgotPassword } from "@/modules/identity/server";
import { text, type FormState } from "@/lib/form-state";

export async function forgotPasswordAction(_previous: FormState, formData: FormData): Promise<FormState> {
  // @public-action: asking for a reset link is possible without being signed in.
  try {
    await forgotPassword(text(formData, "identifier"));
  } catch (error) {
    // Whatever went wrong, the answer is the same: it must not reveal whether an account exists.
    console.error("Password reset request failed", error);
  }
  return {
    ok: true,
    message: "If an account matches, we have emailed a link to reset the password. It works once and expires in an hour.",
  };
}
