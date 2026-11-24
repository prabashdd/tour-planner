import Link from "next/link";
import { Card } from "@/components/ui/layout";
import type { Timeline } from "@/modules/booking/server";
import type { Funnel, Turnaround } from "@/modules/quotation/server";

/**
 * The Manager dashboard's charts (ADR 0037), drawn with plain markup: no chart library. Each has a text version for screen readers (`sr-only`); the colours
 * are the status tokens, so dark mode follows, and none is red (red is the brand).
 */

const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** "3 h", "1.5 days": the wait in the unit a person says it in. */
export function formatWait(hours: number): string {
  if (hours < 1) return "under 1 h";
  if (hours < 48) return `${Math.round(hours)} h`;
  const days = hours / 24;
  return `${Number.isInteger(Math.round(days * 10) / 10) ? Math.round(days) : (Math.round(days * 10) / 10).toFixed(1)} days`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Vehicles over the next 30 days
// ---------------------------------------------------------------------------------------------------------------------

export function FleetTimeline({ timeline }: { timeline: Timeline }) {
  const cols = `repeat(${timeline.days}, minmax(0, 1fr))`;
  const dates = Array.from({ length: timeline.days }, (_, i) => addDays(timeline.start, i));
  const monday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay() === 1;
  const trips = timeline.lanes.flatMap((l) => l.rows.flat().map((b) => ({ lane: l.label, bar: b })));
  return (
    <Card title="Vehicles, next 30 days" description="One row for each vehicle. Green is a trip with nothing missing; amber has something to put right (hover or open it to see what).">
      {timeline.lanes.length === 0 ? (
        <p className="text-sm text-muted">No vehicles are set up yet.</p>
      ) : (
        <>
          <div className="overflow-x-auto" aria-hidden>
            <div className="min-w-[44rem]">
              <div className="grid grid-cols-[8rem_minmax(0,1fr)] border-b border-line pb-1 text-[10px] text-muted">
                <span />
                <div className="grid" style={{ gridTemplateColumns: cols }}>
                  {dates.map((d, i) => (
                    <span key={d} className={`border-l border-divider pl-0.5 ${i === 0 ? "font-bold text-ink" : ""}`}>
                      {i === 0 || monday(d) ? day(d) : ""}
                    </span>
                  ))}
                </div>
              </div>
              {timeline.lanes.map((lane) => (
                <div key={lane.key} className="grid grid-cols-[8rem_minmax(0,1fr)] border-b border-divider">
                  <div className="py-1.5 pr-2">
                    <div className="truncate text-xs font-semibold">{lane.label}</div>
                    <div className="truncate text-[10px] text-muted">{lane.sub}</div>
                  </div>
                  <div className="grid content-center gap-y-1 py-1.5" style={{ gridTemplateColumns: cols, minHeight: "2.25rem" }}>
                    {lane.rows.length === 0 ? <span className="col-span-full self-center text-[10px] text-muted">free</span> : null}
                    {lane.rows.flatMap((row, r) =>
                      row.map((b) => (
                        <Link
                          key={b.id}
                          href={`/quotations/${b.id}`}
                          title={`${b.reference} ${b.clientName}${b.gaps.length ? `: ${b.gaps.join("; ")}` : ""}`}
                          style={{ gridColumn: `${b.startCol + 1} / span ${b.span}`, gridRow: r + 1 }}
                          className={`flex h-7 items-center truncate border px-1.5 text-[11px] font-semibold hover:opacity-80 ${b.cutLeft ? "rounded-l-none" : "rounded-l-md"} ${b.cutRight ? "rounded-r-none" : "rounded-r-md"} ${b.ready ? "border-status-confirmed-fg/40 bg-status-confirmed-bg text-status-confirmed-fg" : "border-status-review-fg/40 bg-status-review-bg text-status-review-fg"}`}
                        >
                          <span className="truncate">{b.clientName}</span>
                        </Link>
                      )),
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <ul className="sr-only">
            {trips.map(({ lane, bar }) => (
              <li key={`${lane}-${bar.id}`}>
                {lane}: {bar.reference} {bar.clientName}, {bar.ready ? "nothing missing" : bar.gaps.join("; ")}
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Review turnaround
// ---------------------------------------------------------------------------------------------------------------------

export function TurnaroundChart({ turnaround }: { turnaround: Turnaround }) {
  const max = Math.max(...turnaround.weeks.map((w) => w.medianHours ?? 0), 1);
  const description =
    turnaround.reviewed === 0 ? "No quotation has been reviewed in the last 8 weeks." : `Median wait ${formatWait(turnaround.medianHours ?? 0)} over the last 8 weeks (${turnaround.reviewed} reviewed).`;
  return (
    <Card title="Review turnaround" description={`From submitted to approved or returned, by the week of the review. ${description}`}>
      <div className="flex h-36 items-end gap-2" aria-hidden>
        {turnaround.weeks.map((w) => (
          <div key={w.start} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
            <span className="text-[11px] font-semibold tabular-nums text-ink-2">{w.medianHours === null ? "" : formatWait(w.medianHours).replace(" days", " d")}</span>
            <div className={`w-full rounded-t-md ${w.medianHours === null ? "h-px bg-line" : "bg-status-finalized-fg"}`} style={w.medianHours === null ? undefined : { height: `${Math.max((w.medianHours / max) * 100 - 14, 3)}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-2 text-[10px] text-muted" aria-hidden>
        {turnaround.weeks.map((w) => (
          <span key={w.start} className="min-w-0 flex-1 text-center">
            {day(w.start)}
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>Median review wait by week</caption>
        <tbody>
          {turnaround.weeks.map((w) => (
            <tr key={w.start}>
              <th>Week of {day(w.start)}</th>
              <td>{w.medianHours === null ? "no reviews" : `${formatWait(w.medianHours)}, ${w.reviewed} reviewed`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// The funnel by month
// ---------------------------------------------------------------------------------------------------------------------

const SERIES = [
  { key: "submitted", label: "Submitted", color: "bg-status-review-fg" },
  { key: "approved", label: "H/O confirmed", color: "bg-status-finalized-fg" },
  { key: "agentConfirmed", label: "Agent confirmed", color: "bg-status-progress-fg" },
  { key: "booked", label: "Booked", color: "bg-status-confirmed-fg" },
] as const;

const monthLabel = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });

export function FunnelChart({ funnel }: { funnel: Funnel }) {
  const max = Math.max(...funnel.months.flatMap((m) => SERIES.map((s) => m[s.key])), 1);
  const reviews = funnel.returned + funnel.approved;
  const returnedShare = reviews ? Math.round((funnel.returned / reviews) * 100) : null;
  return (
    <Card
      title="Quotations by month"
      description={`How many reached each step, by the month it happened.${returnedShare === null ? "" : ` ${returnedShare}% of the ${reviews} reviews in these months ended with the quotation returned for changes.`}`}
    >
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-hidden>
        {SERIES.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-sm ${s.color}`} />
            {s.label}
          </span>
        ))}
      </div>
      <div className="mt-3 flex h-36 items-end gap-3" aria-hidden>
        {funnel.months.map((m) => (
          <div key={m.month} className="flex h-full min-w-0 flex-1 flex-col justify-end">
            <div className="flex h-full items-end justify-center gap-0.5">
              {SERIES.map((s) => (
                <div key={s.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-0.5" title={`${s.label}: ${m[s.key]}`}>
                  <span className="text-[10px] tabular-nums text-ink-2">{m[s.key] || ""}</span>
                  <div className={`w-full max-w-4 rounded-t-sm ${m[s.key] ? s.color : "h-px bg-line"}`} style={m[s.key] ? { height: `${Math.max((m[s.key] / max) * 100 - 16, 4)}%` } : undefined} />
                </div>
              ))}
            </div>
            <span className="mt-1 text-center text-[10px] text-muted">{monthLabel(m.month)}</span>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>Quotations reaching each step, by month</caption>
        <thead>
          <tr>
            <th>Month</th>
            {SERIES.map((s) => (
              <th key={s.key}>{s.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {funnel.months.map((m) => (
            <tr key={m.month}>
              <th>{monthLabel(m.month)}</th>
              {SERIES.map((s) => (
                <td key={s.key}>{m[s.key]}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
