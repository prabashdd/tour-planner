"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/modules/identity/server";
import { markAllRead, openNotification } from "@/modules/notification/server";

/** Open one notification: mark it read and go to what it is about. Only the person's own can be opened. */
export async function openNotificationAction(formData: FormData): Promise<void> {
  const actor = await requireUser();
  const id = formData.get("id");
  const link = typeof id === "string" ? await openNotification(actor, id) : null;
  revalidatePath("/", "layout"); // the bell is in the layout: its number must drop now, not at the next full page load
  redirect(link && link.startsWith("/") && !link.startsWith("//") ? link : "/notifications");
}

/** The bell in the top bar: opening it takes the person to their notifications and clears the number on the bell, as they are now seen. */
export async function openBellAction(): Promise<void> {
  const actor = await requireUser();
  await markAllRead(actor);
  revalidatePath("/", "layout");
  redirect("/notifications");
}

export async function markAllReadAction(): Promise<void> {
  const actor = await requireUser();
  await markAllRead(actor);
  revalidatePath("/", "layout"); // clears the number on the bell too
}
