import { connection } from "next/server";
import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { getCurrentUser } from "@/modules/identity/server";
import { activePlacesConfig, fetchPlacePhoto, imageBytes, UPLOADED_NAME } from "@/modules/masterdata/server";

const HEADERS = {
  "Cache-Control": "private, max-age=600",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; sandbox",
};

/**
 * One picture for the gallery. An uploaded picture ("upload:<id>") comes from our own database; any other reference is Google's, passed through (the key stays
 * on the server; nothing of Google's is saved). Agents only.
 */
export async function GET(request: Request) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  if (!hasPermission(user, PERMISSIONS.PLACE_PHOTOS)) return new Response("Not allowed", { status: 403 });
  const url = new URL(request.url);
  const name = url.searchParams.get("name") ?? "";
  const width = Number(url.searchParams.get("w"));
  const uploaded = UPLOADED_NAME.exec(name);
  if (uploaded) {
    const bytes = await imageBytes(Number(uploaded[1]), width > 0 && width <= 480 ? "thumb" : "full");
    return bytes ? new Response(new Uint8Array(bytes), { headers: { ...HEADERS, "Content-Type": "image/jpeg" } }) : new Response("Not found", { status: 404 });
  }
  const config = await activePlacesConfig();
  if (!config) return new Response("Photos are not available", { status: 404 });
  const photo = await fetchPlacePhoto(name, width, config);
  if (!photo) return new Response("Not found", { status: 404 });
  return new Response(photo.bytes, { headers: { ...HEADERS, "Content-Type": photo.contentType } });
}
