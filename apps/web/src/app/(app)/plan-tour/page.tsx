import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Card, PageHeader } from "@/components/ui/layout";
import { SubmitButton } from "@/components/ui/submit-button";
import { StatusBadge } from "@/components/status-badge";
import { formatUsd } from "@/modules/shared";
import { hasPermission, PERMISSIONS } from "@/modules/identity";
import { listCompanyChoices, requirePagePermission } from "@/modules/identity/server";
import { SelectField } from "@/components/ui/field";
import { badgeFor, costingSheetEnabled, STATUS_LABEL, STEPS } from "@/modules/quotation";
import { listQuotations } from "@/modules/quotation/server";
import { startPlanAction } from "../quotations/actions";
import { startSheetAction } from "../quotations/sheet-actions";
import { shortDate } from "../quotations/_components/quote-view";

export const metadata: Metadata = { title: "Plan Tour" };

/** Where a Draft reopens: the furthest step the Agent reached (the review page counts as the last step). */
const resumeHref = (id: number, step: number, basis: "PLAN" | "SHEET") => {
  if (basis === "SHEET") return `/quotations/${id}/sheet`;
  const slug = STEPS[Math.min(Math.max(step, 1), 7) - 1]!.slug;
  return slug === "review" ? `/quotations/${id}` : `/quotations/${id}/plan/${slug}`;
};

export default async function PlanTourPage({ searchParams }: PageProps<"/plan-tour">) {
  const actor = await requirePagePermission(PERMISSIONS.QUOTATION_CREATE);
  const sp = await searchParams;
  // ADR 0068: a Manager or Head Office user belongs to no Agent company, so they choose the one the quotation is for before the plan starts
  const companies = actor.role === "AGENT" ? null : await listCompanyChoices(actor);
  const companyField = (id: string) =>
    companies ? (
    <SelectField id={id} label="Agent company" name="companyId" required defaultValue="" error={sp.company === "needed" ? "Choose the Agent company" : undefined} hint="The quotation is made for this company. Its name goes on the quotation and the invoice.">
      <option value="">Choose…</option>
      {companies.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </SelectField>
  ) : null;
  const drafts = await listQuotations(actor, { status: "DRAFT", pageSize: 8 });
  const sheetUser = costingSheetEnabled() && hasPermission(actor, PERMISSIONS.QUOTATION_COSTING_SHEET);
  return (
    <>
      <PageHeader title="Plan Tour" description="Plan a trip and build the quotation step by step. Every step saves a Draft, so you can stop at any point and carry on later." />
      <div className="grid max-w-6xl gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <Card title="Start a new plan">
          <ol className="mb-5 flex flex-col gap-2 text-sm">
            {STEPS.map((s) => (
              <li key={s.n} className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-tint text-xs font-bold text-brand-ink">{s.n}</span>
                <span>
                  <strong>{s.label}</strong>: <span className="text-muted">{s.hint}</span>
                </span>
              </li>
            ))}
          </ol>
          <form action={startPlanAction} className="flex flex-col gap-4">
            {companyField("company-plan")}
            <div>
              <SubmitButton pendingLabel="Starting…">Start a new plan</SubmitButton>
            </div>
          </form>
          {sheetUser ? (
            <form action={startSheetAction} className="mt-4 flex flex-col gap-3 border-t border-divider pt-4">
              <p className="mb-3 text-sm text-muted">Prefer the costing sheet? Cost the tour in the same layout as the Excel sheet: hotels and rates by day, distances, vehicle options side by side, entrance fees and markup, with the price updating as you type. You can switch between the two views at any time.</p>
              {companies ? <div>{companyField("company-sheet")}</div> : null}
              <div>
                <SubmitButton variant="secondary" pendingLabel="Starting…">Start in the costing sheet</SubmitButton>
              </div>
            </form>
          ) : null}
        </Card>
        <Card title="Pick up a Draft" description="Plans you started and have not sent or finalized.">
          {drafts.items.length === 0 ? (
            <Alert tone="info">You have no Drafts. Start a new plan.</Alert>
          ) : (
            <ul className="flex flex-col divide-y divide-divider">
              {drafts.items.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <span>
                    <Link href={resumeHref(d.id, d.step, d.basis)} className="font-bold text-link hover:text-link-hover">
                      {d.reference}
                    </Link>{" "}
                    {d.clientName || <span className="text-muted">No client name yet</span>}
                    {d.returned ? <span className="ml-2 text-xs font-bold text-brand-ink">returned with comments</span> : null}
                    <span className="block text-xs text-muted">
                      {d.startDate ? `${shortDate(d.startDate)}${d.nights ? `, ${d.nights} nights` : ""}` : "Dates not set"} · reached step {Math.min(d.step, 7)}
                    </span>
                  </span>
                  <span className="flex items-center gap-3">
                    {d.totalCents ? <span className="font-semibold tabular-nums">{formatUsd(d.totalCents)}</span> : null}
                    <StatusBadge status={badgeFor(d.status)} label={STATUS_LABEL[d.status]} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
