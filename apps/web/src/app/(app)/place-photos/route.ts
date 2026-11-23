import { connection } from "next/server";
import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { getCurrentUser } from "@/modules/identity/server";
import { galleryFor, isGalleryKind } from "@/modules/masterdata/server";

/**
 * The pictures for the gallery on the planning pages: Google's photos of a destination or attraction when they are on and Google has some, otherwise the
 * pictures Head Office uploaded (ADR 0024; vehicles only have uploads). Agents only. An empty list (or nothing set up) makes the button say "No photos".
 */
export async function GET(request: Request) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return Response.json({ photos: [] }, { status: 401 });
  if (!hasPermission(user, PERMISSIONS.PLACE_PHOTOS)) return Response.json({ photos: [] }, { status: 403 });
  const url = new URL(request.url);
  const kind = url.searchParams.get("kind");
  const id = Number(url.searchParams.get("id"));
  if (!isGalleryKind(kind) || !Number.isInteger(id) || id < 1) return Response.json({ photos: [] }, { status: 400 });
  const found = await galleryFor(kind, id);
  return Response.json({ place: found?.place ?? null, source: found?.source ?? null, photos: found?.photos ?? [] }, { headers: { "Cache-Control": "private, max-age=60" } });
}
