import { connection } from "next/server";
import { hasPermission, PERMISSIONS } from "@/modules/identity";
import { getCurrentUser } from "@/modules/identity/server";
import { imageBytes } from "@/modules/masterdata/server";

/** One of the pictures Head Office uploaded (ADR 0024), for the master data screens (`?size=full` for the large copy). Only people who read master data may see it. */
export async function GET(request: Request, { params }: RouteContext<"/admin/master-data/images/[id]">) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  if (!hasPermission(user, PERMISSIONS.MASTERDATA_READ)) return new Response("Not found", { status: 404 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) return new Response("Not found", { status: 404 });
  const size = new URL(request.url).searchParams.get("size") === "full" ? "full" : "thumb";
  const bytes = await imageBytes(id, size);
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" } });
}
