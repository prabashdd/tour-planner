import { and, desc, eq, sql } from "drizzle-orm";
import { companyDetailsFor, contactsFor } from "@/modules/identity/server";
import { guestCount } from "@/modules/quotation";
import type { MovedQuotation } from "@/modules/quotation/server";
import { getSetting } from "@/modules/settings/server";
import { DomainError, formatUsd } from "@/modules/shared";
import { type Tx } from "@/modules/shared/server";
import { packageIncludes, renderInvoicePdf, type InvoiceData } from "./invoice-pdf";
import { creditNote, invoice, invoiceCounter, reservation } from "./schema";

/** FR-12.4: "INV-2026-00012" (with the year, restarting each year) or "INV-00012", from the Settings scheme. */
export function formatInvoiceNumber(scheme: { prefix: string; digits: number; includeYear: boolean }, year: number, n: number): string {
  const running = String(n).padStart(scheme.digits, "0");
  return scheme.includeYear ? `${scheme.prefix}-${year}-${running}` : `${scheme.prefix}-${running}`;
}

/** Take the next number inside the caller's transaction (a row per year, or one for all time): two bookings never share a number. A credit note has its own running number (ADR 0034). */
export async function nextInvoiceNumber(tx: Tx, now: Date = new Date(), kind: "INVOICE" | "CREDIT_NOTE" = "INVOICE"): Promise<string> {
  const [prefix, digits, includeYear] = await Promise.all([getSetting(kind === "INVOICE" ? "invoice.number_prefix" : "invoice.credit_note_prefix", tx), getSetting("invoice.number_digits", tx), getSetting("invoice.number_includes_year", tx)]);
  const year = now.getUTCFullYear();
  const scope = `${kind === "INVOICE" ? "" : "cn-"}${includeYear ? String(year) : "all"}`;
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

/** What an invoice and a credit note share: the company, the bank, the rate, the guest and the trip. */
async function baseData(tx: Tx, quotation: MovedQuotation, now: Date): Promise<Omit<InvoiceData, "kind" | "number" | "version" | "note" | "credit">> {
  const [name, address, phone, email, website, footer, terms, accountsAddress, accountsEmail, showLkr, beneficiary, accountType, bankName, accountNo, branch, swift] = await Promise.all([
    getSetting("company.name", tx),
    getSetting("company.address", tx),
    getSetting("company.phone", tx),
    getSetting("company.email", tx),
    getSetting("company.website", tx),
    getSetting("company.document_footer", tx),
    getSetting("quotation.payment_terms", tx),
    getSetting("company.accounts_address", tx),
    getSetting("company.accounts_email", tx),
    getSetting("invoice.show_lkr", tx),
    getSetting("invoice.bank_beneficiary", tx),
    getSetting("invoice.bank_account_type", tx),
    getSetting("invoice.bank_name", tx),
    getSetting("invoice.bank_account_no", tx),
    getSetting("invoice.bank_branch", tx),
    getSetting("invoice.bank_swift", tx),
  ]);
  const agent = (await contactsFor([quotation.agentId])).get(quotation.agentId);
  const chosen = quotation.agentCompanyId ? (await companyDetailsFor([quotation.agentCompanyId])).get(quotation.agentCompanyId) : undefined; // ADR 0068: the company a Manager chose
  const bank = { beneficiary: String(beneficiary), accountType: String(accountType), bank: String(bankName), accountNo: String(accountNo), branch: String(branch), swift: String(swift) };
  return {
    issuedOn: longDate(now.toISOString().slice(0, 10)),
    quotationReference: quotation.reference,
    clientName: quotation.clientName,
    guests: partyText(quotation),
    dates: quotation.startDate && quotation.endDate ? `${longDate(quotation.startDate)} to ${longDate(quotation.endDate)}` : "",
    agentName: agent ? `${agent.firstName} ${agent.lastName}`.trim() : "Agent",
    agentCompany: chosen?.name ?? agent?.companyName ?? null,
    agentCompanyAddress: chosen ? chosen.address : (agent?.companyAddress ?? null),
    company: { name: String(name), address: String(address), phone: String(phone), email: String(email), website: String(website), footer: String(footer), accountsAddress: String(accountsAddress), accountsEmail: String(accountsEmail) },
    priced: quotation.priced,
    paymentTerms: String(terms),
    destinations: [...new Set(quotation.priced.stays.map((s) => s.destination))].join(", "),
    includes: packageIncludes(quotation.priced),
    usdToLkr: quotation.priced.usdToLkr,
    showLkr: Boolean(showLkr),
    bank: Object.values(bank).some((v) => v.trim()) ? bank : null,
  };
}

/** Write the next version of a reservation's invoice (version 1 at confirmation) and keep it, with its PDF, against the booking (FR-12.3, FR-12.6). */
export async function issueInvoice(tx: Tx, args: { reservationId: number; quotation: MovedQuotation; actorId: string; note: string | null; now?: Date }): Promise<{ number: string; version: number }> {
  const now = args.now ?? new Date();
  const [res] = await tx.select().from(reservation).where(eq(reservation.id, args.reservationId)).limit(1).for("update");
  if (!res) throw new Error("Reservation not found");
  const number = res.invoiceNumber ?? (await nextInvoiceNumber(tx, now));
  const [latest] = await tx.select({ v: invoice.version }).from(invoice).where(eq(invoice.reservationId, res.id)).orderBy(sql`${invoice.version} desc`).limit(1);
  const version = (latest?.v ?? 0) + 1;

  const data: InvoiceData = { ...(await baseData(tx, args.quotation, now)), kind: "INVOICE", number, version, note: args.note, credit: null };
  const pdf = await renderInvoicePdf(data);
  await tx.insert(invoice).values({ reservationId: res.id, number, version, issuedAt: now, issuedBy: args.actorId, totalCents: args.quotation.priced.totalCents, note: args.note, pdf });
  if (!res.invoiceNumber) await tx.update(reservation).set({ invoiceNumber: number, updatedAt: now }).where(and(eq(reservation.id, res.id)));
  return { number, version };
}

/**
 * ADR 0034: a credit note against the booking's invoice. It cannot take off more than the latest invoice's total less the credit notes already issued.
 * Kept, with its PDF, like an invoice version; a mistake is put right with another credit note, never an edit.
 */
export async function issueCreditNote(tx: Tx, args: { reservationId: number; quotation: MovedQuotation; actorId: string; amountCents: number; reason: string; now?: Date }): Promise<{ id: number; number: string }> {
  const now = args.now ?? new Date();
  const [res] = await tx.select().from(reservation).where(eq(reservation.id, args.reservationId)).limit(1).for("update");
  if (!res) throw new Error("Reservation not found");
  if (!res.invoiceNumber) throw new DomainError("state", "There is no invoice to credit yet.");
  const [latest] = await tx.select({ total: invoice.totalCents }).from(invoice).where(eq(invoice.reservationId, res.id)).orderBy(desc(invoice.version)).limit(1);
  const [credited] = await tx.select({ sum: sql<number>`coalesce(sum(${creditNote.amountCents}), 0)::int` }).from(creditNote).where(eq(creditNote.reservationId, res.id));
  const room = (latest?.total ?? 0) - (credited?.sum ?? 0);
  if (args.amountCents > room) throw new DomainError("invalid", `A credit note can take off at most ${formatUsd(Math.max(room, 0))}: the invoice total less the credit notes already issued.`, { amount: `At most ${formatUsd(Math.max(room, 0))}` });
  const number = await nextInvoiceNumber(tx, now, "CREDIT_NOTE");
  const data: InvoiceData = { ...(await baseData(tx, args.quotation, now)), kind: "CREDIT_NOTE", number, version: 1, note: null, credit: { invoiceNumber: res.invoiceNumber, reason: args.reason, amountCents: args.amountCents } };
  const pdf = await renderInvoicePdf(data);
  const [row] = await tx.insert(creditNote).values({ reservationId: res.id, number, invoiceNumber: res.invoiceNumber, amountCents: args.amountCents, reason: args.reason, issuedAt: now, issuedBy: args.actorId, pdf }).returning({ id: creditNote.id });
  return { id: row!.id, number };
}
