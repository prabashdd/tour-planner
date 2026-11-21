import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusBadge } from "@/components/status-badge";
import { buttonClass } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/layout";
import { PERMISSIONS } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { badgeFor, STATUS_LABEL, TRIP_TYPE_LABEL } from "@/modules/quotation";
import { getCostingSheet, sheetLookups } from "@/modules/quotation/server";
import { isDomainError } from "@/modules/shared";
import { KeyValue } from "../../../admin/master-data/ui";
import { loadQuotation, parseId } from "../../_lib/load";
import { CostingSheet } from "../../_components/costing-sheet";
import { shortDate } from "../../_components/quote-view";
import { ViewSwitch } from "../../_components/view-switch";

export const metadata: Metadata = { title: "Costing sheet" };

export default async function CostingSheetPage({ params }: PageProps<"/quotations/[id]/sheet">) {
  const id = parseId((await params).id);
  const actor = await requirePagePermission(PERMISSIONS.QUOTATION_COSTING_SHEET);
  const { quotation: q } = await loadQuotation(id);
  let view;
  try {
    view = await getCostingSheet(actor, id);
  } catch (error) {
    if (isDomainError(error) && (error.code === "not_found" || error.code === "forbidden")) notFound();
    throw error;
  }
  const lookups = await sheetLookups(actor);
  const { plan } = view;

  return (
    <>
      <PageHeader
        title={`${view.reference}: costing sheet`}
        description={`${view.clientName || "No client name yet"} · ${plan.startDate ? `${shortDate(plan.startDate)} to ${plan.endDate ? shortDate(plan.endDate) : "?"}` : "dates not set"}`}
        actions={
          <>
            <ViewSwitch id={id} current="sheet" />
            <StatusBadge status={badgeFor(q.shownStatus)} label={STATUS_LABEL[q.shownStatus]} />
            <a href={`/quotations/${id}/sheet/export`} download className={buttonClass("secondary")}>
              Download as Excel
            </a>
            <Link href={`/print/quotations/${id}`} target="_blank" className={buttonClass("secondary")}>
              Print or save as PDF
            </Link>
          </>
        }
      />
      <p className="-mt-3 mb-6 text-sm">
        <Link href="/quotations" className="font-semibold text-link hover:text-link-hover">
          ← All quotations
        </Link>
      </p>

      <div className="flex max-w-[110rem] flex-col gap-6">
        <Card
          title="The trip"
          description={q.can.edit ? "Guests, dates and nationality come from the trip details, shared with the step-by-step view." : undefined}
        >
          <KeyValue
            items={[
              ["Trip type", TRIP_TYPE_LABEL[plan.tripType]],
              ["Nationality", view.nationalityName],
              ["Dates", plan.startDate && plan.endDate ? `${shortDate(plan.startDate)} to ${shortDate(plan.endDate)} (${view.priced.summary.nights ?? "?"} nights)` : null],
              ["Paying guests", `${view.persons} (${plan.adults} adult${plan.adults === 1 ? "" : "s"}${plan.kidAges.length ? `, ${plan.kidAges.length} child${plan.kidAges.length === 1 ? "" : "ren"}` : ""}${plan.infants ? `; ${plan.infants} infant${plan.infants === 1 ? "" : "s"} travel free` : ""})`],
              ["Agent", q.agentName],
            ]}
          />
          {q.can.edit ? (
            <p className="mt-3 text-sm">
              <Link href={`/quotations/${id}/plan/trip`} className="font-semibold text-link hover:text-link-hover">
                Edit the trip details
              </Link>
            </p>
          ) : null}
        </Card>

        <CostingSheet
          key={`${view.basis}-${view.derived}-${view.frozen}`}
          id={id}
          initial={view.sheet}
          editable={view.canEdit && view.basis === "SHEET"}
          basis={view.basis}
          derived={view.derived}
          frozen={view.frozen}
          canSwitch={view.canEdit}
          persons={view.persons}
          extraKm={view.extraKm}
          childAges={plan.kidAges}
          tripType={plan.tripType}
          nationality={plan.nationality}
          startDate={plan.startDate}
          lookups={lookups}
          tripIssues={view.priced.issues.filter((i) => i.step === 1)}
        />
      </div>
    </>
  );
}
