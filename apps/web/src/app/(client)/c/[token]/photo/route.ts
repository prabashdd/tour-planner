import { connection } from "next/server";
import { clientHotelPhoto } from "@/modules/booking/server";
import { clientIp } from "@/modules/identity/server";

/**
 * A photo of one of the booking's hotels, for the client's link page (`?p=<hotel>&i=<0..2>`). Passed through from Google or taken from Head Office's own photos; nothing is saved.
 */
// @public-route (the unguessable token in the address is the credential; see ADR 0012)
export async function GET(request: Request, { params }: RouteContext<"/c/[token]/photo">) {
  await connection();
  const { token } = await params;
  const url = new URL(request.url);
  const photo = await clientHotelPhoto(token, await clientIp(), Number(url.searchParams.get("p")), Number(url.searchParams.get("i")));
  if (!photo) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(photo.bytes), {
    headers: {
      "Content-Type": photo.contentType,
      "Cache-Control": "private, max-age=600",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
