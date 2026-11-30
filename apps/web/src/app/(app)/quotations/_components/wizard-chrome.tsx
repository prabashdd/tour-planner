import Link from "next/link";
import { formatUsd } from "@/modules/shared";
import { STEPS, stepApplies, type AgentView, type Issue, type PricedQuotation, type StepNumber } from "@/modules/quotation";
import { Card } from "@/components/ui/layout";
import { RateRows } from "./agent-rates";

export const stepHref = (id: number, n: StepNumber) => (n === 7 ? `/quotations/${id}` : `/quotations/${id}/plan/${STEPS[n - 1]!.slug}`);

/** The seven steps. A Draft can be left at any step and picked up from the dashboard later (FR-8.6). */
export function Stepper({ id, current, tripType, reached, issues, editable }: { id: number; current: StepNumber; tripType: string; reached: number; issues: Issue[]; editable: boolean }) {
  return (
    <nav aria-label="Planning steps" className="mb-6 overflow-x-auto">
      <ol className="flex min-w-max gap-2">
        {STEPS.map((s) => {
          const applies = stepApplies(s.n, tripType);
          const errors = issues.filter((i) => i.step === s.n && i.severity === "error").length;
          const isCurrent = s.n === current;
          const body = (
            <>
              <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${isCurrent ? "bg-white text-brand" : errors && s.n <= reached ? "bg-brand text-white" : s.n < reached ? "bg-status-confirmed-bg text-status-confirmed-fg" : "bg-page text-muted"}`}>
                {s.n < reached && !errors && applies ? "✓" : s.n}
              </span>
              <span className="flex flex-col text-left leading-tight">
                <span className="text-sm font-semibold">{s.label}</span>
                <span className={`text-[11px] ${isCurrent ? "text-white/80" : "text-muted"}`}>{applies ? s.hint : "Not needed for this trip type"}</span>
              </span>
            </>
          );
          const cls = `flex items-center gap-2.5 rounded-lg border px-3 py-2 ${isCurrent ? "border-brand bg-brand text-white" : applies ? "border-line-input bg-surface hover:bg-brand-tint" : "border-line bg-surface opacity-50"}`;
          return (
            <li key={s.n}>
              {applies && (editable || s.n === 7) ? (
                <Link href={stepHref(id, s.n)} aria-current={isCurrent ? "step" : undefined} className={cls}>
                  {body}
                </Link>
              ) : (
                <span className={cls}>{body}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** FR-8.3: the running cost, always in view while the plan is built. */
export function RunningCost({ priced, id, agentView = null }: { priced: PricedQuotation; id: number; agentView?: AgentView | null }) {
  const errors = priced.issues.filter((i) => i.severity === "error").length;
  // ADR 0073: an Agent is not shown the running cost: only the rate per person once the plan is complete
  if (agentView) {
    return (
      <aside className="rounded-lg border border-line bg-surface p-4 lg:sticky lg:top-4">
        <div className="text-xs font-bold uppercase tracking-wider text-muted">Rate per person</div>
        <div className="mt-3">
          {agentView.rates ? <RateRows rates={agentView.rates} roomBased={agentView.roomBased} /> : <p className="text-sm text-muted">The rates appear once the plan is complete.</p>}
        </div>
        <div className="mt-1 text-xs text-muted">
          US dollars{priced.summary.guests ? ` for ${priced.summary.guests} guest${priced.summary.guests === 1 ? "" : "s"}` : ""}
          {priced.summary.nights ? `, ${priced.summary.nights} nights` : ""}
          {priced.summary.season ? `, ${priced.summary.season.toLowerCase()} season` : ""}
        </div>
        {priced.summary.totalKm > 0 ? (
          <div className="mt-3 flex items-baseline justify-between gap-3 border-t border-divider pt-3">
            <span className="text-xs font-bold uppercase tracking-wider text-muted">Distance</span>
            <span className="text-xl font-extrabold tabular-nums">{priced.summary.totalKm.toLocaleString("en-US")} km</span>
          </div>
        ) : null}
        {priced.summary.vehicle ? (
          <dl className="mt-3 flex flex-col gap-1 border-t border-divider pt-3 text-sm">
            <Row label="Vehicle" value={priced.summary.vehicle} />
          </dl>
        ) : null}
        <p className={`mt-3 text-xs font-semibold ${errors ? "text-brand-ink" : "text-status-confirmed-fg"}`}>
          {errors ? `${errors} thing${errors === 1 ? "" : "s"} to fix before it can be sent` : "Complete: ready to send to your Manager"}
        </p>
        <Link href={`/quotations/${id}`} className="mt-1 inline-block text-xs font-semibold text-link hover:text-link-hover">
          Open the quotation
        </Link>
      </aside>
    );
  }
  return (
    <aside className="rounded-lg border border-line bg-surface p-4 lg:sticky lg:top-4">
      <div className="text-xs font-bold uppercase tracking-wider text-muted">Running cost</div>
      <div className="mt-1 text-3xl font-extrabold tabular-nums">{formatUsd(priced.totalCents)}</div>
      <div className="text-xs text-muted">
        US dollars{priced.summary.guests ? ` for ${priced.summary.guests} guest${priced.summary.guests === 1 ? "" : "s"}` : ""}
        {priced.summary.nights ? `, ${priced.summary.nights} nights` : ""}
        {priced.summary.season ? `, ${priced.summary.season.toLowerCase()} season` : ""}
      </div>
      {priced.summary.totalKm > 0 ? (
        <div className="mt-3 flex items-baseline justify-between gap-3 border-t border-divider pt-3">
          <span className="text-xs font-bold uppercase tracking-wider text-muted">Distance</span>
          <span className="text-xl font-extrabold tabular-nums">{priced.summary.totalKm.toLocaleString("en-US")} km</span>
        </div>
      ) : null}
      <dl className="mt-3 flex flex-col gap-1 border-t border-divider pt-3 text-sm">
        <Row label="Subtotal" value={formatUsd(priced.subtotalCents)} />
        <Row label={`Tax (${priced.taxPercent}% on entry fees)`} value={formatUsd(priced.taxCents)} />
        {priced.discountCents ? <Row label="Discount" value={`-${formatUsd(priced.discountCents)}`} /> : null}
        <Row label="Markup in prices" value={`${priced.markupPercent}%`} />
        {priced.summary.vehicle ? <Row label="Vehicle" value={priced.summary.vehicle} /> : null}
      </dl>
      <p className={`mt-3 text-xs font-semibold ${errors ? "text-brand-ink" : "text-status-confirmed-fg"}`}>
        {errors ? `${errors} thing${errors === 1 ? "" : "s"} to fix before it can be sent` : "Complete: ready to review"}
      </p>
      <Link href={`/quotations/${id}`} className="mt-1 inline-block text-xs font-semibold text-link hover:text-link-hover">
        Open the quotation
      </Link>
    </aside>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

/** What is missing or worth a look, with a link to the step that fixes it. */
export function IssueList({ issues, id, only }: { issues: Issue[]; id: number; only?: StepNumber }) {
  const shown = issues.filter((i) => (only ? i.step === only : true));
  if (!shown.length) return null;
  return (
    <ul className="flex flex-col gap-2">
      {shown.map((i) => (
        <li key={`${i.code}|${i.message}`} className={`rounded-md border px-3 py-2 text-sm ${i.severity === "error" ? "border-brand/40 bg-brand-tint text-brand-ink" : "border-line bg-page text-ink-2"}`}>
          <span className="font-bold">{i.severity === "error" ? "Required: " : "Note: "}</span>
          {i.message}{" "}
          {!only ? (
            <Link href={i.where === "sheet" ? `/quotations/${id}/sheet` : stepHref(id, i.step)} className="font-semibold underline">
              {i.where === "sheet" ? "Open the costing sheet" : `Go to step ${i.step}`}
            </Link>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function StepFrame({ id, priced, agentView = null, children, stepper }: { id: number; priced: PricedQuotation; agentView?: AgentView | null; children: React.ReactNode; stepper: React.ReactNode }) {
  return (
    <>
      {stepper}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="flex min-w-0 flex-col gap-6">{children}</div>
        <RunningCost priced={priced} id={id} agentView={agentView} />
      </div>
    </>
  );
}

export { Card };
