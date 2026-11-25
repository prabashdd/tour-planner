import { connection } from "next/server";
import { getCurrentUser } from "@/modules/identity/server";
import { getItineraryWord } from "@/modules/booking/server";
import { isDomainError } from "@/modules/shared";

/**
 * The Itinerary as a Word file to edit and share (ADR 0043), for Managers and Head Office. Made fresh on every request from the booking as it is now and never
 * stored: it is a working copy, not an issued document.
 */
export async function GET(_request: Request, { params }: RouteContext<"/quotations/[id]/itinerary/word">) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  const { id } = await params;
  const quotationId = Number(id);
  if (!Number.isInteger(quotationId) || quotationId < 1) return new Response("Not found", { status: 404 });
  try {
    const word = await getItineraryWord(user, quotationId);
    return new Response(new Uint8Array(word.bytes), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="${word.filename}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (isDomainError(error)) return new Response(error.code === "forbidden" ? "Forbidden" : "Not found", { status: error.code === "forbidden" ? 403 : 404 });
    throw error;
  }
}
