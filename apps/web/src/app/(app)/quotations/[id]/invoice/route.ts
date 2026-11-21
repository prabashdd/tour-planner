import { connection } from "next/server";
import { getCurrentUser } from "@/modules/identity/server";
import { getInvoicePdf } from "@/modules/booking/server";
import { isDomainError } from "@/modules/shared";

/** The invoice PDF of a booking (the latest version, or `?v=2`). Only people who may see the quotation can download it. */
export async function GET(request: Request, { params }: RouteContext<"/quotations/[id]/invoice">) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) return new Response("Not found", { status: 404 });
  const v = Number(new URL(request.url).searchParams.get("v"));
  try {
    const pdf = await getInvoicePdf(user, id, Number.isInteger(v) && v > 0 ? v : undefined);
    if (!pdf) return new Response("Not found", { status: 404 });
    return new Response(new Uint8Array(pdf.bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${pdf.filename}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (isDomainError(error)) return new Response("Not found", { status: 404 });
    throw error;
  }
}
