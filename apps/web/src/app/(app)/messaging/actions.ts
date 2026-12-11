"use server";

import { isDomainError } from "@/modules/shared";
import { PERMISSIONS } from "@/modules/identity";
import { requirePermission } from "@/modules/identity/server";
import type { ChatMessage } from "@/modules/messaging";
import { sendMessage } from "@/modules/messaging/server";

export type SendResult = { ok: true; message: ChatMessage } | { ok: false; error: string };

/** Send one text message to a colleague. The sender is the signed-in person; the other person must be allowed to use messages too. */
export async function sendMessageAction(toId: string, text: string): Promise<SendResult> {
  const actor = await requirePermission(PERMISSIONS.MESSAGING_USE);
  try {
    return { ok: true, message: await sendMessage(actor, String(toId), String(text)) };
  } catch (error) {
    if (isDomainError(error)) return { ok: false, error: error.message };
    throw error;
  }
}
