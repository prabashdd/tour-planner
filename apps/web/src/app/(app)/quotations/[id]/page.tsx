import type { Metadata } from "next";
import Link from "next/link";
import { photoButtonIds } from "@/components/place-photos-button";
import { StatusBadge } from "@/components/status-badge";
import { buttonClass } from "@/components/ui/button";
import { Alert, Card, PageHeader } from "@/components/ui/layout";
import { SubmitButton } from "@/components/ui/submit-button";
import { getNationality, listDefaultDistances, listDestinations } from "@/modules/masterdata/server";
import { formatUsd } from "@/modules/shared";
import { badgeFor, GUIDE_TYPE_LABEL, STATUS_LABEL, TRIP_TYPE_LABEL } from "@/modules/quotation";
import { getBooking, listClientLinks, listDocuments } from "@/modules/booking/server";
import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { getEnv } from "@/modules/shared/server";
import { promotionOptions } from "@/modules/quotation/server";
import { KeyValue } from "../../admin/master-data/ui";
import { copyQuotationAction } from "../actions";
import { loadQuotation, one, parseId } from "../_lib/load";
import { BookingPanel } from "../_components/booking-panel";
import { ClientLinkCard } from "../_components/client-link-card";
import { DocumentsCard } from "../_components/documents-card";
import { SavePackageCard } from "../_components/save-package-card";
import { ItineraryView, QuoteTable, shortDate, StayNotes } from "../_components/quote-view";
import { IssueList, Stepper } from "../_components/wizard-chrome";
import { TransportExtras } from "../_components/transport-extras";
import { ViewSwitch } from "../_components/view-switch";
import { AGENT_SHARE_STATUSES as AGENT_MAY_SHARE } from "@/modules/quotation";
import { AgentRates } from "../_components/agent-rates";
import { AgentActions, PricingPanel, ReviewPanel } from "../_components/workflow-panel";

export const metadata: Metadata = { title: "Quotation" };

const EVENT_LABEL: Record<string, string> = {
  CREATED: "Started",
  SUBMITTED: "Submitted for review",
  RETURNED: "Returned to the Agent",
  APPROVED: "Approved (H/O confirmed)",
  FINALIZED: "Finalized (H/O confirmed)",
  AGENT_CONFIRMED: "Confirmed by the Agent (the client accepted)",
  WITHDRAWN: "Taken back by the Agent",
  CANCELLED: "Cancelled",
  COPIED: "Started as a copy",
  EXTRA_KM: "Extra distance set by the Manager",
  PROMOTION: "Special offer set by the Manager",
  DAY_EXTRA_KM: "Extra touring distance on a day set by the Manager",
  DEFAULT_DISTANCES: "Default distances changed by the Manager",
  ARRIVAL_CHARGES: "Arrival day charge amounts set by the Manager",
  TRANSPORT_COST_ADDED: "Driver cost or trip expense added by the Manager",
  TRANSPORT_COST_REMOVED: "Driver cost or trip expense removed by the Manager",
  MISC_ADDED: "Cost added by the Manager",
  MISC_REMOVED: "Cost removed by the Manager",
  SHEET_ON: "Priced on the Manager's costing sheet",
  SHEET_OFF: "Priced on the plan again",
  CONVERTED: "Converted to a reservation",
  CONFIRMED: "Booking confirmed",
  TRIP_STARTED: "Trip started",
  TRIP_COMPLETED: "Trip completed",
  RESERVATION_CANCELLED: "Reservation cancelled",
};

export default async function QuotationPage({ params, searchParams }: PageProps<"/quotations/[id]">) {
  const id = parseId((await params).id);
  const sp = await searchParams;
  const { actor, quotation: q } = await loadQuotation(id);
  const { plan, priced } = q;
  const nationality = plan.nationality ? await getNationality(plan.nationality) : null;
  // Photos of each day's destination and of the planned attractions, for the people who may see them (ADR 0023, 0024)
  const attractionIds = plan.activities.flatMap((a) => (a.attractionId ? [a.attractionId] : []));
  const [destinationsWithPhotos, attractionsWithPhotos] = await Promise.all([photoButtonIds("destination", plan.destinations.map((d) => d.destinationId)), photoButtonIds("attraction", attractionIds)]);
  const photoLinks =
    destinationsWithPhotos.size || attractionsWithPhotos.size
      ? {
          destinations: Object.fromEntries((await listDestinations()).filter((d) => destinationsWithPhotos.has(d.id)).map((d) => [d.name, d.id])),
          activities: Object.fromEntries(plan.activities.flatMap((a) => (a.attractionId && attractionsWithPhotos.has(a.attractionId) ? [[a.id, a.attractionId] as const] : []))),
        }
      : undefined;
  // ADR 0073: the Manager applies the special offer (while reviewing, or on a plan of their own); an Agent is not shown one
  const promotions = (q.can.edit || q.can.review) && q.pricingBasis === "PLAN" && !q.agentView ? await promotionOptions(actor, id) : [];
  // the default distances the Manager may take off this quotation (ADR 0051)
  const defaultDistances =
    q.can.addMisc && plan.tripType !== "ACCOMMODATION_ONLY"
      ? (await listDefaultDistances()).filter((d) => d.active || plan.defaultDistancesRemoved.includes(d.id)).map((d) => ({ id: d.id, position: d.position, fromName: d.fromName, toName: d.toName, km: d.km, kept: !plan.defaultDistancesRemoved.includes(d.id) }))
      : [];
  const booking = q.status !== "DRAFT" && q.status !== "SUBMITTED" ? await getBooking(actor, id) : null;
  const documents = booking?.booking && ["CONFIRMED", "IN_PROGRESS", "COMPLETED"].includes(q.status) ? await listDocuments(actor, id) : [];
  // The Agent who owns the quotation, the Manager and Head Office share its itinerary (ADR 0027)
  // ADR 0073: an Agent shares the itinerary only once the Manager has confirmed the tour (not before)
  const mayShare = ((hasPermission(actor, PERMISSIONS.BOOKING_MANAGE) && q.agentId === actor.id && (actor.role !== "AGENT" || AGENT_MAY_SHARE.includes(q.status))) || hasPermission(actor, PERMISSIONS.BOOKING_OPERATIONS)) && ["FINALIZED", "AGENT_CONFIRMED", "CONVERTED", "CONFIRMED", "IN_PROGRESS", "COMPLETED"].includes(q.status);
  const links = mayShare ? await listClientLinks(actor, id) : [];
  const errors = priced.issues.filter((i) => i.severity === "error");
  const showIssues = (q.can.edit || q.can.review) && priced.issues.length > 0;
  const guideLabel = priced.summary.guideType ?? (plan.transport.guideType ? GUIDE_TYPE_LABEL[plan.transport.guideType] : null);

  return (
    <>
      <PageHeader
        title={q.reference}
        description={`${q.clientName || "No client name yet"} · ${plan.startDate ? `${shortDate(plan.startDate)} to ${plan.endDate ? shortDate(plan.endDate) : "?"}` : "dates not set"}`}
        actions={
          <>
            {q.can.seeSheet ? <ViewSwitch id={id} current="steps" /> : null}
            <StatusBadge status={badgeFor(q.shownStatus)} label={STATUS_LABEL[q.shownStatus]} />
            {q.can.edit ? (
              <Link href={`/quotations/${id}/plan/trip`} className={buttonClass("secondary")}>
                Edit the plan
              </Link>
            ) : null}
            {q.agentView && !AGENT_MAY_SHARE.includes(q.status) ? null : (
              <Link href={`/print/quotations/${id}`} target="_blank" className={buttonClass("secondary")}>
                Print or save as PDF
              </Link>
            )}
          </>
        }
      />
      <p className="-mt-3 mb-6 text-sm">
        <Link href="/quotations" className="font-semibold text-link hover:text-link-hover">
          ← All quotations
        </Link>
      </p>

      {q.can.edit ? <Stepper id={id} current={7} tripType={plan.tripType} reached={q.step} issues={priced.issues} editable /> : null}

      <div className="flex max-w-6xl flex-col gap-6">
        {one(sp.saved) ? <Alert tone="success">Saved.</Alert> : null}
        {q.status === "DRAFT" && q.lastComment ? (
          <Alert tone="info">
            <strong>{q.managerName ?? "Your Manager"} returned this quotation with a comment:</strong> {q.lastComment}
          </Alert>
        ) : null}
        {q.status === "SUBMITTED" ? (
          <Alert tone="info">
            Submitted for review: any Manager can pick it up. The itinerary and price cannot be changed while it is being reviewed.
          </Alert>
        ) : null}
        {q.shownStatus === "FINALIZED" ? (
          <Alert tone="success">
            H/O confirmed{q.finalizedAt ? ` on ${q.finalizedAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : ""}. The itinerary and price are locked as presented to the client.
            {q.validUntil ? ` Valid until ${shortDate(q.validUntil)}.` : ""}
            {q.can.agentConfirm ? " Confirm it below once the client accepts." : ""}
          </Alert>
        ) : null}
        {q.status === "AGENT_CONFIRMED" ? (
          <Alert tone="success">Confirmed by the Agent. The Manager now converts it to a reservation; Transport then allocates the vehicle and driver and Reservation books the hotels. The itinerary and price stay locked.</Alert>
        ) : null}
        {q.shownStatus === "EXPIRED" ? <Alert tone="error">This quotation was valid until {q.validUntil ? shortDate(q.validUntil) : "a date that has passed"} and has expired. Copy it into a new Draft to quote again at today&apos;s prices.</Alert> : null}
        {q.status === "CANCELLED" ? <Alert tone="error">This quotation was cancelled.</Alert> : null}

        <Card title="The trip">
          <KeyValue
            items={[
              ["Trip type", TRIP_TYPE_LABEL[plan.tripType]],
              ["Nationality", nationality?.name ?? null],
              ["Dates", plan.startDate && plan.endDate ? `${shortDate(plan.startDate)} to ${shortDate(plan.endDate)} (${priced.summary.nights ?? "?"} nights)` : null],
              ["Season", priced.summary.season],
              ["Guests", `${plan.adults} adult${plan.adults === 1 ? "" : "s"}${plan.kidAges.length ? `, ${plan.kidAges.length} kid${plan.kidAges.length === 1 ? "" : "s"} (${plan.kidAges.join(", ")})` : ""}${plan.infants ? `, ${plan.infants} infant${plan.infants === 1 ? "" : "s"}` : ""}`],
              [
                "Flights",
                [
                  q.flights.arrivalTime ? `Arrives ${q.flights.arrivalTime}${q.flights.arrivalFlight ? ` (${q.flights.arrivalFlight})` : ""}` : null,
                  q.flights.departureTime ? `Departs ${q.flights.departureTime}${q.flights.departureFlight ? ` (${q.flights.departureFlight})` : ""}` : null,
                ]
                  .filter(Boolean)
                  .join("; ") || null,
              ],
              ["Vehicle", priced.summary.vehicle ? `${priced.summary.vehicle}${priced.summary.seats ? ` (${priced.summary.seats} seats needed)` : ""}` : null],
              ["Guide", guideLabel],
              ["Distance", priced.summary.totalKm ? `${priced.summary.totalKm} km` : null],
              ["Agent", q.agentName],
              ["Company", q.agentCompany],
              ["Reviewed by", q.managerName],
              ["Notes", plan.notes],
            ]}
          />
        </Card>

        {q.can.edit && q.pricingBasis === "PLAN" && !q.agentView ? <PricingPanel quotation={q} promotions={promotions} /> : null}
        {q.pricingBasis === "SHEET" && q.can.seeSheet ? (
          <Alert tone="info">
            This quotation is priced on the costing sheet{priced.perPerson ? `: ${formatUsd(priced.perPerson.cents)} per person (${priced.perPerson.option}, twin share)` : ""}.{" "}
            <Link href={`/quotations/${id}/sheet`} className="font-semibold underline">
              Open the costing sheet
            </Link>
          </Alert>
        ) : null}

        <section aria-labelledby="quote-heading" className="flex flex-col gap-3">
          <h2 id="quote-heading" className="text-lg font-extrabold">
            Quotation
          </h2>
          {q.agentView ? <AgentRates view={q.agentView} currency={priced.currency} frozen={q.frozen} /> : q.seePrices ? <QuoteTable priced={priced} showMargin={q.pricingBasis !== "SHEET" || q.can.seeSheet} /> : <p className="rounded-lg border border-line bg-surface p-4 text-sm text-muted">Prices are not shown to your role.</p>}
          <div className="rounded-lg border border-line bg-surface p-4 text-sm">
            <KeyValue
              items={[
                ["Currency", "US dollars (USD)"],
                ["Validity", q.validUntil ? `Until ${shortDate(q.validUntil)}` : `${q.validityDays} days from the day it is finalized`],
                // the pointer to Settings is for Head Office; an Agent sees only that the terms are to be confirmed, and the rupee rate is a cost figure for Managers and Head Office
                ["Payment terms", q.paymentTerms || (hasPermission(actor, PERMISSIONS.SETTINGS_MANAGE) ? "Not set yet (Settings > Quotations)" : "To be confirmed")],
                ...(q.can.seeSheet ? ([["Exchange rate used for rupee prices", `Rs ${priced.usdToLkr} per US dollar`]] as [string, string][]) : []),
              ]}
            />
          </div>
        </section>

        {q.can.addMisc || q.can.review || q.can.setExtraKm ? (
          <ReviewPanel
            quotation={q}
            defaultDistances={defaultDistances}
            promotions={promotions}
            destinations={plan.destinations.map((d, i) => ({ id: d.destinationId, name: priced.stays.find((s) => s.position === i)?.destination ?? `Destination ${i + 1}`, nights: d.nights }))}
          />
        ) : null}

        <AgentActions quotation={q} nationalityName={nationality?.name ?? ""} />

        {booking ? <BookingPanel state={booking} nationalityName={nationality?.name ?? ""} /> : null}

        {documents.length ? <DocumentsCard quotationId={id} groups={documents} canReissue={booking?.booking?.can.reissue ?? false} canHotelVouchers={booking?.booking?.can.hotelVouchers ?? false} canWrite={hasPermission(actor, PERMISSIONS.BOOKING_OPERATIONS) && ["CONFIRMED", "IN_PROGRESS"].includes(q.status)} canWord={hasPermission(actor, PERMISSIONS.BOOKING_OPERATIONS) && ["CONFIRMED", "IN_PROGRESS"].includes(q.status)} /> : null}

        {mayShare ? <ClientLinkCard quotationId={id} links={links} appUrl={getEnv().APP_URL} canCreate /> : null}

        {hasPermission(actor, PERMISSIONS.PACKAGES_MANAGE) && priced.complete && q.status !== "CANCELLED" ? <SavePackageCard quotationId={id} defaultName={q.clientName ? `${q.clientName}'s trip` : q.reference} canShare={actor.role === "ADMIN"} /> : null}

        {priced.stays.length ? (
          <section className="flex flex-col gap-3">
            <h2 className="text-lg font-extrabold">Hotels, terms and child rules</h2>
            <StayNotes priced={priced} websites />
          </section>
        ) : null}

        {!q.can.transportExtras ? <TransportExtras quotation={q} /> : null}

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-extrabold">Itinerary</h2>
          <ItineraryView days={q.itinerary} details={["CONFIRMED", "IN_PROGRESS", "COMPLETED"].includes(q.status)} photoLinks={photoLinks} />
        </section>

        <Card title="History">
          <ol className="flex flex-col gap-2 text-sm">
            {q.events.map((e) => (
              <li key={e.id}>
                <span className="font-semibold">{EVENT_LABEL[e.kind] ?? e.kind}</span> by {e.actorName}{" "}
                <span className="text-muted">{e.at.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                {e.comment ? <span className="block text-muted">{e.comment}</span> : null}
              </li>
            ))}
          </ol>
          {q.can.duplicate ? (
            <form action={copyQuotationAction} className="mt-4">
              <input type="hidden" name="quotationId" value={q.id} />
              <SubmitButton variant="secondary">Copy into a new Draft</SubmitButton>
            </form>
          ) : null}
        </Card>

        {/* Last on the page, so the red items are not the first thing seen. */}
        {showIssues ? (
          <Card title={errors.length ? "To fix before this can be sent" : "Worth a look"}>
            <IssueList issues={priced.issues} id={id} />
          </Card>
        ) : null}
      </div>
    </>
  );
}
