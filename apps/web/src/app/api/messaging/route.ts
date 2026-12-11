import { connection } from "next/server";
import { hasPermission, PERMISSIONS } from "@/modules/identity";
import { getCurrentUser } from "@/modules/identity/server";
import { snapshot } from "@/modules/messaging/server";

/**
 * What the chat bubble polls for (ADR 0081): the unread count, the person's conversations and, with ?with=<user id>, one conversation (which marks what
 * the other person wrote as read). Always the signed-in person's own: the id of a conversation partner is a filter, never a way to read someone else's chat.
 * ?people=0 leaves out the list of colleagues, which the bubble needs only when it is open.
 */
export async function GET(request: Request) {
  await connection();
  const headers = { "Cache-Control": "private, no-store" };
  const user = await getCurrentUser();
  if (!user) return new Response(null, { status: 401, headers });
  if (!hasPermission(user, PERMISSIONS.MESSAGING_USE)) return new Response(null, { status: 403, headers });
  const url = new URL(request.url);
  const result = await snapshot(user, { withId: url.searchParams.get("with"), includePeople: url.searchParams.get("people") !== "0" });
  return Response.json(result, { headers });
}
