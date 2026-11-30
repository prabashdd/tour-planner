import { connection } from "next/server";
import { getCurrentUser } from "@/modules/identity/server";
import { getTechnicalVisitsPdf } from "@/modules/booking/server";
import { isDomainError } from "@/modules/shared";

/**
 * The technical visits Transport ticked, as a PDF list to take along (ADR 0065). Made fresh on every request from the booking as it is now and never stored.
 * Transport, the Manager and Head Office only.
 */
export async function GET(_request: Request, { params }: RouteContext<"/quotations/[id]/technical-visits">) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  const { id } = await params;
  const quotationId = Number(id);
  if (!Number.isInteger(quotationId) || quotationId < 1) return new Response("Not found", { status: 404 });
  try {
    const pdf = await getTechnicalVisitsPdf(user, quotationId);
    return new Response(new Uint8Array(pdf.bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${pdf.filename}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (isDomainError(error)) {
      if (error.code === "forbidden") return new Response("Forbidden", { status: 403 });
      if (error.code === "state") return new Response(error.message, { status: 409 }); // says what to do first, for example to save the visits
      return new Response("Not found", { status: 404 });
    }
    throw error;
  }
}
