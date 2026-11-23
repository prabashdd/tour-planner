import { eq } from "drizzle-orm";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import { writtenSchema, type WrittenItinerary } from "./itinerary-prompt";
import { reservation, writtenItinerary } from "./schema";

/** Reading the issued written itinerary (ADR 0017), apart from writing it, so the documents can read it without a cycle. */

/** The issued written itinerary of a reservation, or null. */
export async function issuedWritten(db: DbOrTx, reservationId: number): Promise<WrittenItinerary | null> {
  const [row] = await db.select({ issued: writtenItinerary.issued }).from(writtenItinerary).where(eq(writtenItinerary.reservationId, reservationId)).limit(1);
  const parsed = row?.issued ? writtenSchema.safeParse(row.issued) : null;
  return parsed?.success ? parsed.data : null;
}

/** The issued written itinerary of a quotation's booking, for the client link. */
export async function issuedWrittenForQuotation(quotationId: number, db: DbOrTx = getDb()): Promise<WrittenItinerary | null> {
  const [res] = await db.select({ id: reservation.id }).from(reservation).where(eq(reservation.quotationId, quotationId)).limit(1);
  return res ? issuedWritten(db, res.id) : null;
}
