import { connection } from "next/server";
import { clientPicture } from "@/modules/booking/server";
import { clientIp } from "@/modules/identity/server";

/** One uploaded picture of the client's trip (ADR 0025). Only a picture the trip shows is served, to someone holding a live link. */
// @public-route (the unguessable token in the address is the credential; see ADR 0012)
export async function GET(request: Request, { params }: RouteContext<"/c/[token]/image/[imageId]">) {
  await connection();
  const { token, imageId } = await params;
  const size = new URL(request.url).searchParams.get("size") === "thumb" ? "thumb" : "full";
  const found = await clientPicture(token, await clientIp(), Number(imageId), size);
  if (!found) return new Response("Not found", { status: 404 });
  return new Response(found.bytes as BodyInit, { headers: { "Content-Type": found.contentType, "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox" } });
}
