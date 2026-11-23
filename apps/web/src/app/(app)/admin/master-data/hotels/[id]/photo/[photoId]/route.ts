import { connection } from "next/server";
import { hasPermission, PERMISSIONS } from "@/modules/identity";
import { getCurrentUser } from "@/modules/identity/server";
import { propertyPhotoImage } from "@/modules/masterdata/server";

/** One of Head Office's photos of a hotel, for the hotel screen (`?size=full` for the large copy). Only people who maintain master data may see it. */
export async function GET(request: Request, { params }: RouteContext<"/admin/master-data/hotels/[id]/photo/[photoId]">) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  if (!hasPermission(user, PERMISSIONS.MASTERDATA_READ)) return new Response("Not found", { status: 404 });
  const { id, photoId } = await params;
  const propertyId = Number(id);
  const photo = Number(photoId);
  if (!Number.isInteger(propertyId) || propertyId < 1 || !Number.isInteger(photo) || photo < 1) return new Response("Not found", { status: 404 });
  const size = new URL(request.url).searchParams.get("size") === "full" ? "full" : "thumb";
  const bytes = await propertyPhotoImage(propertyId, photo, size);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" } });
}
