import { connection } from "next/server";
import { getCurrentUser } from "@/modules/identity/server";
import { getDocumentPdf } from "@/modules/booking/server";
import { isDomainError } from "@/modules/shared";

/** One version of one document of a booking (Itinerary, Reservation Voucher, Service Voucher) as a PDF. Only people who may see the quotation can download it. */
export async function GET(_request: Request, { params }: RouteContext<"/quotations/[id]/documents/[docId]">) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  const { id, docId } = await params;
  const quotationId = Number(id);
  const documentId = Number(docId);
  if (!Number.isInteger(quotationId) || quotationId < 1 || !Number.isInteger(documentId) || documentId < 1) return new Response("Not found", { status: 404 });
  try {
    const pdf = await getDocumentPdf(user, quotationId, documentId);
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
