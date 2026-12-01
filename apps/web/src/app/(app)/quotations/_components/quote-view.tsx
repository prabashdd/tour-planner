import type { ReactNode } from "react";
import { HotelWebsiteButton } from "@/components/hotel-website-button";
import { formatUsd } from "@/modules/shared";
import { SECTION_LABEL, type PricedQuotation, type Section } from "@/modules/quotation";
import { shortDate } from "./itinerary-view";

// The itinerary and the date helpers live in itinerary-view.tsx (client-safe); they are re-exported so the pages keep importing them from here.
export { ItineraryView, shortDate, weekdayDate } from "./itinerary-view";

const ORDER: Section[] = ["ACCOMMODATION", "INCLUSIONS", "ARRIVAL", "SPECIAL", "TRANSPORT", "EXTRA_MILEAGE", "DRIVER_COSTS", "GUIDE", "ACTIVITIES", "TUK_TUK", "MISC"];

const qty = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/**
 * The itemised quotation (FR-9.3, FR-9.4): every charge as its own line at the price the client pays, with subtotal, tax,
 * discounts and the final total. The Agent's markup is built into the lines, so the client never sees a margin;
 * `showMargin` adds it as an internal note for the Agent and the Manager only.
 */
export function QuoteTable({ priced, showMargin = false }: { priced: PricedQuotation; showMargin?: boolean }) {
  const groups = ORDER.map((s) => ({ section: s, lines: priced.lines.filter((l) => l.section === s) })).filter((g) => g.lines.length);
  const th = "border-b border-line px-3 py-2 text-xs font-bold uppercase tracking-wider text-muted";
  const td = "border-b border-divider px-3 py-2 align-top";
  if (!groups.length) return <p className="text-sm text-muted">Nothing is priced yet. Prices appear here as you add hotels, transport and activities.</p>;
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface">
      <table className="w-full min-w-[40rem] border-collapse text-left text-sm">
        <thead>
          <tr>
            <th className={th}>Item</th>
            <th className={`${th} text-right`}>Qty</th>
            <th className={`${th} text-right`}>Price</th>
            <th className={`${th} text-right`}>Amount</th>
          </tr>
        </thead>
        {groups.map((g) => {
          const sectionTotal = g.lines.reduce((s, l) => s + l.sellCents, 0);
          return (
            <tbody key={g.section}>
              <tr>
                <th colSpan={3} className="bg-page px-3 py-2 text-xs font-bold uppercase tracking-wider text-ink-2">
                  {SECTION_LABEL[g.section]}
                </th>
                <th className="bg-page px-3 py-2 text-right text-xs font-bold tabular-nums text-ink-2">{formatUsd(sectionTotal)}</th>
              </tr>
              {g.lines.map((l) => (
                <tr key={l.key}>
                  <td className={td}>
                    <div className="font-medium">{l.label}</div>
                    {l.detail ? <div className="mt-0.5 text-xs text-muted">{l.detail}</div> : null}
                    {l.taxable ? <div className="mt-0.5 text-xs text-muted">Guest entry fee: tax applies</div> : null}
                  </td>
                  <td className={`${td} text-right tabular-nums`}>{qty(l.quantity)}</td>
                  <td className={`${td} text-right tabular-nums`}>{formatUsd(l.quantity ? Math.round(l.sellCents / l.quantity) : l.sellCents)}</td>
                  <td className={`${td} text-right tabular-nums`}>{formatUsd(l.sellCents)}</td>
                </tr>
              ))}
            </tbody>
          );
        })}
        <tfoot>
          <Total label="Subtotal" value={formatUsd(priced.subtotalCents)} />
          {priced.basis === "SHEET" ? null : <Total label={`Tax: ${priced.taxPercent}% on guest entry fees`} value={formatUsd(priced.taxCents)} />}
          {priced.basis === "SHEET" ? null : priced.discounts.length ? (
            priced.discounts.map((d) => (
              <Total key={d.promotionId} label={`Discount: ${d.name}${d.type === "COMPLIMENTARY" && d.description ? ` (${d.description})` : ""}`} value={d.type === "COMPLIMENTARY" ? "Included" : `-${formatUsd(d.cents)}`} />
            ))
          ) : (
            <Total label="Discounts" value={formatUsd(0)} />
          )}
          {priced.perPerson ? <Total label={`Per person (${priced.perPerson.option}, sharing a double room)`} value={formatUsd(priced.perPerson.cents)} /> : null}
          <tr>
            <td colSpan={3} className="bg-brand-tint px-3 py-3 text-right text-sm font-extrabold">
              Total ({priced.currency})
            </td>
            <td className="bg-brand-tint px-3 py-3 text-right text-base font-extrabold tabular-nums">{formatUsd(priced.totalCents)}</td>
          </tr>
          {showMargin ? (
            <tr>
              <td colSpan={4} className="px-3 py-2 text-xs text-muted">
                Internal: cost {formatUsd(priced.costCents)}; your markup {priced.markupPercent}% = {formatUsd(priced.markupCents)}, built into the prices above. Not shown to the client.
              </td>
            </tr>
          ) : null}
        </tfoot>
      </table>
    </div>
  );
}

function Total({ label, value }: { label: string; value: ReactNode }) {
  return (
    <tr>
      <td colSpan={3} className="border-b border-divider px-3 py-2 text-right text-sm">
        {label}
      </td>
      <td className="border-b border-divider px-3 py-2 text-right text-sm font-semibold tabular-nums">{value}</td>
    </tr>
  );
}

const flag = (v: boolean | null) => (v === null ? "not stated" : v ? "included" : "not included");

/** Hotel terms the client should see: tax and service charge, the child rule applied and why, dietary notes, cancellation (FR-3.6). */
export function StayNotes({ priced, websites = false }: { priced: PricedQuotation; /** Offer a link to each hotel's own website (the Agent's page, not the printed copy). */ websites?: boolean }) {
  if (!priced.stays.length) return null;
  return (
    <div className="flex flex-col gap-4">
      {priced.stays.map((s) => (
        <div key={s.position} className="rounded-lg border border-line bg-surface p-4 text-sm print:break-inside-avoid">
          <h3 className="font-bold">
            {s.property} <span className="font-normal text-muted">({s.destination}, {s.roomType})</span>
            {websites && s.propertyId ? (
              <span className="ml-3 inline-block align-middle">
                <HotelWebsiteButton propertyId={s.propertyId} />
              </span>
            ) : null}
          </h3>
          <p className="mt-0.5 text-xs text-muted">
            {shortDate(s.checkIn)} to {shortDate(s.checkOut)}, {s.nights} night{s.nights === 1 ? "" : "s"}. Tax {flag(s.taxIncluded)}; service charge {flag(s.serviceChargeIncluded)} in the rate.
          </p>
          {s.inclusions.length ? <p className="mt-2">Inclusions: {s.inclusions.join(", ")}.</p> : null}
          <ul className="mt-2 flex flex-col gap-1">
            {s.rooms.flatMap((r, ri) =>
              [...(s.rooms.length > 1 ? [`${r.label}:`] : []), ...r.explain, ...r.warnings].map((x, i) => (
                <li key={`${ri}-${i}`} className={x.endsWith(":") ? "font-semibold" : ""}>
                  {x}
                </li>
              )),
            )}
          </ul>
          {s.restrictions.map((x) => (
            <p key={x} className="mt-1 font-semibold text-brand-ink">
              {x}
            </p>
          ))}
          {s.dietary.map((x) => (
            <p key={x} className="mt-1">
              {x}
            </p>
          ))}
          {s.cancellation.length ? (
            <details className="mt-2 print:open">
              <summary className="cursor-pointer text-xs font-bold text-ink-2">Cancellation terms</summary>
              <ul className="mt-1 list-disc pl-5 text-xs">
                {s.cancellation.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      ))}
    </div>
  );
}
