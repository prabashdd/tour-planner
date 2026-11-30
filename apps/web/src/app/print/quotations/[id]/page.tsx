import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getNationality } from "@/modules/masterdata/server";
import { requireUser } from "@/modules/identity/server";
import { AGENT_SHARE_STATUSES, GUIDE_TYPE_LABEL, STATUS_LABEL, TRIP_TYPE_LABEL } from "@/modules/quotation";
import { getQuotation } from "@/modules/quotation/server";
import { getSetting } from "@/modules/settings/server";
import { isDomainError } from "@/modules/shared";
import { ItineraryView, QuoteTable, shortDate, StayNotes } from "../../../(app)/quotations/_components/quote-view";
import { PrintButton } from "./print-button";

export const metadata: Metadata = { title: "Quotation" };

/**
 * A clean page for printing or saving as PDF (FR-8.5): company details, the itinerary, the itemised quotation without the
 * Agent's margin, hotel terms, payment terms and validity. A quotation that is not Finalized says so.
 */
export default async function PrintQuotationPage({ params }: PageProps<"/print/quotations/[id]">) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const actor = await requireUser();
  const q = await getQuotation(actor, id).catch((e: unknown) => {
    if (isDomainError(e)) notFound();
    throw e;
  });
  // ADR 0073: an Agent prints the itinerary only once the Manager has confirmed the tour, and with no price on it (their own markup is not in ours)
  const forAgent = q.agentView !== null;
  if (forAgent && !AGENT_SHARE_STATUSES.includes(q.status)) notFound();
  const [name, address, phone, email, website, footer] = await Promise.all(
    ["company.name", "company.address", "company.phone", "company.email", "company.website", "company.document_footer"].map((k) => getSetting(k as "company.name")),
  );
  const { plan, priced } = q;
  const nationality = plan.nationality ? await getNationality(plan.nationality) : null;
  const final = q.shownStatus === "FINALIZED";

  return (
    <main className="mx-auto max-w-4xl px-6 py-8 text-sm print:max-w-none print:px-0 print:py-0">
      <div className="mb-6 flex items-center justify-between gap-3 print:hidden">
        <Link href={`/quotations/${id}`} className="font-semibold text-link hover:text-link-hover">
          ← Back to the quotation
        </Link>
        <PrintButton />
      </div>

      <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-brand pb-4">
        <div>
          <h1 className="text-2xl font-extrabold">{String(name)}</h1>
          <p className="mt-1 whitespace-pre-line text-muted">{[String(address), String(phone), String(email), String(website)].filter(Boolean).join("\n")}</p>
        </div>
        <div className="text-right">
          <p className="text-lg font-extrabold">Quotation {q.reference}</p>
          <p className="text-muted">{final ? "Finalized" : `${STATUS_LABEL[q.shownStatus]}: not final, prices may change`}</p>
          {q.validUntil ? <p className="font-semibold">Valid until {shortDate(q.validUntil)}</p> : null}
        </div>
      </header>

      <section className="mt-5 grid gap-x-8 gap-y-1 sm:grid-cols-2">
        <p>
          <strong>Client:</strong> {q.clientName || "-"}
        </p>
        <p>
          <strong>Trip:</strong> {TRIP_TYPE_LABEL[plan.tripType]}
        </p>
        <p>
          <strong>Dates:</strong> {plan.startDate && plan.endDate ? `${shortDate(plan.startDate)} to ${shortDate(plan.endDate)} (${priced.summary.nights} nights)` : "-"}
        </p>
        <p>
          <strong>Guests:</strong> {plan.adults} adult{plan.adults === 1 ? "" : "s"}
          {plan.kidAges.length ? `, ${plan.kidAges.length} kid${plan.kidAges.length === 1 ? "" : "s"}` : ""}
          {plan.infants ? `, ${plan.infants} infant${plan.infants === 1 ? "" : "s"}` : ""}
        </p>
        <p>
          <strong>Nationality:</strong> {nationality?.name ?? "-"}
        </p>
        <p>
          <strong>Transport:</strong> {priced.summary.vehicle ?? "-"}
          {priced.summary.guideType ? `, ${priced.summary.guideType}` : plan.transport.guideType ? `, ${GUIDE_TYPE_LABEL[plan.transport.guideType]}` : ""}
        </p>
      </section>

      <section className="mt-6">
        <h2 className="mb-2 text-lg font-extrabold">Itinerary</h2>
        <ItineraryView days={q.itinerary} details={["CONFIRMED", "IN_PROGRESS", "COMPLETED"].includes(q.status)} />
      </section>

      {forAgent ? null : (
      <section className="mt-6 print:break-before-page">
        <h2 className="mb-2 text-lg font-extrabold">Price</h2>
        <QuoteTable priced={priced} />
        <p className="mt-3">
          <strong>Currency:</strong> US dollars (USD). <strong>Validity:</strong> {q.validUntil ? `until ${shortDate(q.validUntil)}` : `${q.validityDays} days from the day it is finalized`}.
        </p>
        {q.paymentTerms ? (
          <p className="mt-1 whitespace-pre-line">
            <strong>Payment terms:</strong> {q.paymentTerms}
          </p>
        ) : null}
      </section>
      )}

      {priced.stays.length ? (
        <section className="mt-6">
          <h2 className="mb-2 text-lg font-extrabold">Hotels and terms</h2>
          <StayNotes priced={priced} />
        </section>
      ) : null}

      {String(footer) ? <footer className="mt-8 border-t border-line pt-3 text-xs text-muted">{String(footer)}</footer> : null}
    </main>
  );
}
