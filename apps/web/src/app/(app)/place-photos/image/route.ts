import { connection } from "next/server";
import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { getCurrentUser } from "@/modules/identity/server";
import { activePlacesConfig, fetchPlacePhoto } from "@/modules/masterdata/server";

/** One photo, passed through from Google for the gallery (the key stays on the server; nothing is saved). Agents only. */
export async function GET(request: Request) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  if (!hasPermission(user, PERMISSIONS.PLACE_PHOTOS)) return new Response("Not allowed", { status: 403 });
  const config = await activePlacesConfig();
  if (!config) return new Response("Photos are not available", { status: 404 });
  const url = new URL(request.url);
  const photo = await fetchPlacePhoto(url.searchParams.get("name") ?? "", Number(url.searchParams.get("w")), config);
  if (!photo) return new Response("Not found", { status: 404 });
  return new Response(photo.bytes, {
    headers: {
      "Content-Type": photo.contentType,
      "Cache-Control": "private, max-age=600",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
