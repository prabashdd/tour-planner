import { and, eq, sql } from "drizzle-orm";
import { contactsFor } from "@/modules/identity/server";
import { guestCount } from "@/modules/quotation";
import type { MovedQuotation } from "@/modules/quotation/server";
import { getSetting } from "@/modules/settings/server";
import { type Tx } from "@/modules/shared/server";
import { renderInvoicePdf, type InvoiceData } from "./invoice-pdf";
import { invoice, invoiceCounter, reservation } from "./schema";

/** FR-12.4: "INV-2026-00012" (with the year, restarting each year) or "INV-00012", from the Settings scheme. */
export function formatInvoiceNumber(scheme: { prefix: string; digits: number; includeYear: boolean }, year: number, n: number): string {
  const running = String(n).padStart(scheme.digits, "0");
  return scheme.includeYear ? `${scheme.prefix}-${year}-${running}` : `${scheme.prefix}-${running}`;
}

/** Take the next number inside the caller's transaction (a row per year, or one for all time): two bookings never share a number. */
export async function nextInvoiceNumber(tx: Tx, now: Date = new Date()): Promise<string> {
  const [prefix, digits, includeYear] = await Promise.all([getSetting("invoice.number_prefix", tx), getSetting("invoice.number_digits", tx), getSetting("invoice.number_includes_year", tx)]);
  const year = now.getUTCFullYear();
  const scope = includeYear ? String(year) : "all";
  const [row] = await tx
    .insert(invoiceCounter)
    .values({ scope, last: 1 })
    .onConflictDoUpdate({ target: invoiceCounter.scope, set: { last: sql`${invoiceCounter.last} + 1` } })
    .returning({ last: invoiceCounter.last });
  return formatInvoiceNumber({ prefix: String(prefix), digits: Number(digits), includeYear: Boolean(includeYear) }, year, row!.last);
}

const longDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function partyText(q: MovedQuotation): string {
  const kids = q.plan.kidAges.length;
  const parts = [`${q.plan.adults} adult${q.plan.adults === 1 ? "" : "s"}`];
  if (kids) parts.push(`${kids} child${kids === 1 ? "" : "ren"}`);
  if (q.plan.infants) parts.push(`${q.plan.infants} infant${q.plan.infants === 1 ? "" : "s"}`);
  return guestCount(q.plan) ? parts.join(", ") : "";
}

/** Write the next version of a reservation's invoice (version 1 at confirmation) and keep it, with its PDF, against the booking (FR-12.3, FR-12.6). */
export async function issueInvoice(tx: Tx, args: { reservationId: number; quotation: MovedQuotation; actorId: string; note: string | null; now?: Date }): Promise<{ number: string; version: number }> {
  const now = args.now ?? new Date();
  const [res] = await tx.select().from(reservation).where(eq(reservation.id, args.reservationId)).limit(1).for("update");
  if (!res) throw new Error("Reservation not found");
  const number = res.invoiceNumber ?? (await nextInvoiceNumber(tx, now));
  const [latest] = await tx.select({ v: invoice.version }).from(invoice).where(eq(invoice.reservationId, res.id)).orderBy(sql`${invoice.version} desc`).limit(1);
  const version = (latest?.v ?? 0) + 1;

  const [name, address, phone, email, website, footer, terms] = await Promise.all([
    getSetting("company.name", tx),
    getSetting("company.address", tx),
    getSetting("company.phone", tx),
    getSetting("company.email", tx),
    getSetting("company.website", tx),
    getSetting("company.document_footer", tx),
    getSetting("quotation.payment_terms", tx),
  ]);
  const agent = (await contactsFor([args.quotation.agentId])).get(args.quotation.agentId);
  const data: InvoiceData = {
    number,
    version,
    issuedOn: longDate(now.toISOString().slice(0, 10)),
    quotationReference: args.quotation.reference,
    clientName: args.quotation.clientName,
    guests: partyText(args.quotation),
    dates: args.quotation.startDate && args.quotation.endDate ? `${longDate(args.quotation.startDate)} to ${longDate(args.quotation.endDate)}` : "",
    agentName: agent ? `${agent.firstName} ${agent.lastName}`.trim() : "Agent",
    agentCompany: agent?.companyName ?? null,
    company: { name: String(name), address: String(address), phone: String(phone), email: String(email), website: String(website), footer: String(footer) },
    priced: args.quotation.priced,
    paymentTerms: String(terms),
    note: args.note,
  };
  const pdf = await renderInvoicePdf(data);
  await tx.insert(invoice).values({ reservationId: res.id, number, version, issuedAt: now, issuedBy: args.actorId, totalCents: args.quotation.priced.totalCents, note: args.note, pdf });
  if (!res.invoiceNumber) await tx.update(reservation).set({ invoiceNumber: number, updatedAt: now }).where(and(eq(reservation.id, res.id)));
  return { number, version };
}
