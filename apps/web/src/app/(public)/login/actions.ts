"use server";

import { redirect } from "next/navigation";
import { signIn } from "@/modules/identity/server";
import { safeNext, text, toFormState, type FormState } from "@/lib/form-state";

export async function loginAction(_previous: FormState, formData: FormData): Promise<FormState> {
  // @public-action: this is the sign-in itself, so nobody is signed in yet.
  const next = safeNext(text(formData, "next"));
  let step: "SESSION" | "CHALLENGE";
  try {
    step = (await signIn(text(formData, "identifier"), text(formData, "password"))).next;
  } catch (error) {
    return toFormState(error, formData);
  }
  // The password was right but this person also uses an authenticator app (ADR 0044): carry on to the code.
  redirect(step === "CHALLENGE" ? `/login/verify${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}` : next);
}
