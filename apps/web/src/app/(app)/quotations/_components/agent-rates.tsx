import { formatUsd } from "@/modules/shared";
import type { AgentView } from "@/modules/quotation";

const ROWS = [
  { key: "single", label: "Single room", hint: "one guest in a room" },
  { key: "double", label: "Double room", hint: "two guests sharing" },
  { key: "triple", label: "Triple room", hint: "three guests sharing" },
] as const;

/** ADR 0073: the rate per person for a single, a double and a triple room: the only price an Agent is shown. */
export function RateRows({ rates, roomBased = true, size = "md" }: { rates: NonNullable<AgentView["rates"]>; roomBased?: boolean; size?: "md" | "lg" }) {
  // a tour with no hotel has no rooms: one rate per person
  if (!roomBased) {
    return (
      <dl className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-sm font-semibold">Per person</dt>
          <dd className={`${size === "lg" ? "text-xl" : "text-base"} font-extrabold tabular-nums`}>{rates.double === null ? <span className="text-sm font-semibold text-muted">Not available</span> : formatUsd(rates.double)}</dd>
        </div>
      </dl>
    );
  }
  return (
    <dl className="flex flex-col gap-2">
      {ROWS.map((r) => (
        <div key={r.key} className="flex items-baseline justify-between gap-3">
          <dt className="text-sm">
            <span className="font-semibold">{r.label}</span> <span className="text-xs text-muted">{r.hint}</span>
          </dt>
          <dd className={`${size === "lg" ? "text-xl" : "text-base"} font-extrabold tabular-nums`}>{rates[r.key] === null ? <span className="text-sm font-semibold text-muted">Not available</span> : formatUsd(rates[r.key]!)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The Agent's price on the quotation page: the three rates, and the entrance fees with the VAT in them. */
export function AgentRates({ view, currency, frozen = false }: { view: AgentView; currency: string; /** The price is locked (approved or later), so a missing rate means it was made before rates were kept. */ frozen?: boolean }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-lg border border-line bg-surface p-4">
        <div className="text-xs font-bold uppercase tracking-wider text-muted">Rate per person ({currency})</div>
        {view.rates ? (
          <div className="mt-3">
            <RateRows rates={view.rates} roomBased={view.roomBased} size="lg" />
            <p className="mt-3 text-xs text-muted">{view.roomBased ? "Our rate for each guest, by the room they share." : "Our rate for each guest."} It does not include your own markup. Children are priced by your Manager.</p>
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted">{frozen ? "No rate per person was kept for this quotation: it was made before rates per person were introduced." : "The rates appear once the plan is complete."}</p>
        )}
      </div>
      {view.entranceFees.length ? (
        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full min-w-[32rem] border-collapse text-left text-sm">
            <thead>
              <tr>
                <th className="border-b border-line px-3 py-2 text-xs font-bold uppercase tracking-wider text-muted">Entrance fees and activities (18% VAT included)</th>
                <th className="border-b border-line px-3 py-2 text-right text-xs font-bold uppercase tracking-wider text-muted">Qty</th>
                <th className="border-b border-line px-3 py-2 text-right text-xs font-bold uppercase tracking-wider text-muted">Price</th>
                <th className="border-b border-line px-3 py-2 text-right text-xs font-bold uppercase tracking-wider text-muted">Amount</th>
              </tr>
            </thead>
            <tbody>
              {view.entranceFees.map((f, i) => (
                <tr key={`${f.label}-${i}`}>
                  <td className="border-b border-divider px-3 py-2 align-top">
                    <div className="font-medium">{f.label}</div>
                    {f.detail ? <div className="mt-0.5 text-xs text-muted">{f.detail}</div> : null}
                  </td>
                  <td className="border-b border-divider px-3 py-2 text-right tabular-nums">{Number.isInteger(f.quantity) ? f.quantity : f.quantity.toFixed(1)}</td>
                  <td className="border-b border-divider px-3 py-2 text-right tabular-nums">{formatUsd(f.unitCents)}</td>
                  <td className="border-b border-divider px-3 py-2 text-right tabular-nums">{formatUsd(f.amountCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
