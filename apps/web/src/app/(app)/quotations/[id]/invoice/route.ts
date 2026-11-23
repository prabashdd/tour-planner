import { connection } from "next/server";
import { getCurrentUser } from "@/modules/identity/server";
import { getCreditNotePdf, getInvoicePdf } from "@/modules/booking/server";
import { isDomainError } from "@/modules/shared";

/** The invoice PDF of a booking (the latest version, or `?v=2`), or a credit note (`?cn=<id>`). Only people who may see the quotation can download it. */
export async function GET(request: Request, { params }: RouteContext<"/quotations/[id]/invoice">) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) return new Response("Not found", { status: 404 });
  const params2 = new URL(request.url).searchParams;
  const v = Number(params2.get("v"));
  const cn = Number(params2.get("cn"));
  try {
    const pdf = Number.isInteger(cn) && cn > 0 ? await getCreditNotePdf(user, id, cn) : await getInvoicePdf(user, id, Number.isInteger(v) && v > 0 ? v : undefined);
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
