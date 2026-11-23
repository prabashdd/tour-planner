import { connection } from "next/server";
import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { getCurrentUser } from "@/modules/identity/server";
import { placePhotos, type PhotoKind } from "@/modules/masterdata/server";

/**
 * Which photos Google has for a destination or an attraction, for the gallery on the planning pages. Agents only. Nothing is stored;
 * an empty list (or no key set up) makes the page leave the button out.
 */
export async function GET(request: Request) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return Response.json({ photos: [] }, { status: 401 });
  if (!hasPermission(user, PERMISSIONS.PLACE_PHOTOS)) return Response.json({ photos: [] }, { status: 403 });
  const url = new URL(request.url);
  const kind = url.searchParams.get("kind");
  const id = Number(url.searchParams.get("id"));
  if ((kind !== "destination" && kind !== "attraction") || !Number.isInteger(id) || id < 1) return Response.json({ photos: [] }, { status: 400 });
  const found = await placePhotos(kind as PhotoKind, id);
  return Response.json({ place: found?.place ?? null, photos: found?.photos ?? [] }, { headers: { "Cache-Control": "private, max-age=300" } });
}
