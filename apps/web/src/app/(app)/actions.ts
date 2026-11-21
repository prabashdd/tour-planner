"use server";

import { redirect } from "next/navigation";
import { requireUser, signOut } from "@/modules/identity/server";

export async function signOutAction(): Promise<void> {
  await requireUser();
  await signOut();
  redirect("/login?signedout=1");
}
