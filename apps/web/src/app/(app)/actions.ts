"use server";

import { redirect } from "next/navigation";
import { safeNext } from "@/lib/form-state";
import { requireUser, signOut } from "@/modules/identity/server";

/** Signs out. With reason "idle" (ADR 0060) the sign-in page says why, and brings the person back to the page they were on. */
export async function signOutAction(formData?: FormData): Promise<void> {
  await requireUser();
  await signOut();
  if (formData?.get("reason") === "idle") {
    const next = safeNext(formData.get("next"));
    redirect(next === "/" ? "/login?idle=1" : `/login?idle=1&next=${encodeURIComponent(next)}`);
  }
  redirect("/login?signedout=1");
}
