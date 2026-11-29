"use server";

import { redirect } from "next/navigation";
import { abandonSignIn, completeSignIn, IdentityError } from "@/modules/identity/server";
import { safeNext, text, toFormState, type FormState } from "@/lib/form-state";

export async function verifyCodeAction(_previous: FormState, formData: FormData): Promise<FormState> {
  // @public-action: the second step of signing in, so nobody is signed in yet; it works only with the sign-in cookie set after the password.
  try {
    await completeSignIn(text(formData, "code"));
  } catch (error) {
    if (error instanceof IdentityError && error.code === "CHALLENGE_EXPIRED") redirect("/login?timeout=1");
    return toFormState(error, formData, ["code"]);
  }
  redirect(safeNext(text(formData, "next")));
}

export async function backToPasswordAction(): Promise<void> {
  // @public-action: forgets the half-finished sign-in of this browser; there is no user yet.
  await abandonSignIn();
  redirect("/login");
}
