"use server";

import { redirect } from "next/navigation";
import { signIn } from "@/modules/identity/server";
import { safeNext, text, toFormState, type FormState } from "@/lib/form-state";

export async function loginAction(_previous: FormState, formData: FormData): Promise<FormState> {
  // @public-action: this is the sign-in itself, so nobody is signed in yet.
  try {
    await signIn(text(formData, "identifier"), text(formData, "password"));
  } catch (error) {
    return toFormState(error, formData);
  }
  redirect(safeNext(text(formData, "next")));
}
