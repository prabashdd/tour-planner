import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Alert, Card } from "@/components/ui/layout";
import { StatusBadge } from "@/components/status-badge";
import { SubmitButton } from "@/components/ui/submit-button";
import { buttonClass } from "@/components/ui/button";
import { PlacePhotosButton } from "@/components/place-photos-button";
import { formatUsd } from "@/modules/shared";
import type { QuotationView, StayOptions } from "@/modules/quotation/server";
import { chooseStayAction, removeStayAction } from "../actions";
import { shortDate } from "./quote-view";

const words = (v: string) => v.replaceAll("_", " ").toLowerCase();

type Segment = { position: number; destinationName: string; checkIn: string; checkOut: string; nights: number };

/** Step 3: a hotel and room for each destination, with the child rule applied and why shown before the Agent confirms (FR-3.6). */
export function StayStep({
  quotation,
  segments,
  options,
  changing,
  dietaryNames,
}: {
  quotation: QuotationView;
  segments: Segment[];
  options: Map<number, StayOptions | null>;
  changing: number | null;
  dietaryNames: Record<number, string>;
}) {
  const { plan, priced } = quotation;
  return (
    <>
      <Alert tone="info">
        Choose a hotel and room for every destination. Hotels are suggested for your dates, the guest&apos;s nationality, the group and its dietary needs; rooms are split for the party (pairs share a Double, a single adult takes a Single). Meal plans are set on the next step; until then prices use Bed &amp; Breakfast.
      </Alert>
      {segments.map((seg) => {
        const chosen = plan.stays.find((s) => s.position === seg.position);
        const note = priced.stays.find((s) => s.position === seg.position);
        const stayLines = priced.lines.filter((l) => l.key.startsWith(`stay-${seg.position}-`) || l.key.startsWith(`inc-${seg.position}-`));
        const total = stayLines.reduce((s, l) => s + l.sellCents, 0);
        const showSuggestions = !chosen || changing === seg.position;
        const opts = options.get(seg.position);
        return (
          <Card key={seg.position} title={`${seg.position + 1}. ${seg.destinationName}`} description={`${shortDate(seg.checkIn)} to ${shortDate(seg.checkOut)}, ${seg.nights} night${seg.nights === 1 ? "" : "s"}`}>
            <div id={`stay-${seg.position}`} />
            {chosen && note ? (
              <div className="mb-4 rounded-lg border border-status-confirmed-fg/30 bg-status-confirmed-bg/40 p-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-base font-bold">{note.property}</p>
                    <p className="text-muted">
                      {note.roomType}
                      {note.rooms.length > 1 ? `, ${note.rooms.length} rooms` : ""}. Tax {note.taxIncluded === null ? "not stated" : note.taxIncluded ? "included" : "not included"}; service charge {note.serviceChargeIncluded === null ? "not stated" : note.serviceChargeIncluded ? "included" : "not included"}.
                    </p>
                  </div>
                  <p className="text-lg font-extrabold tabular-nums">{formatUsd(total)}</p>
                </div>
                <ul className="mt-3 flex flex-col gap-1">
                  {note.rooms.flatMap((r, ri) =>
                    [...(note.rooms.length > 1 ? [`${r.label}:`] : []), ...r.explain, ...r.warnings.map((w) => `Check: ${w}`)].map((x, i) => (
                      <li key={`${ri}-${i}`} className={x.endsWith(":") ? "font-semibold" : x.startsWith("Check:") ? "font-semibold text-brand-ink" : ""}>
                        {x}
                      </li>
                    )),
                  )}
                  {note.restrictions.map((x) => (
                    <li key={x} className="font-semibold text-brand-ink">
                      {x}
                    </li>
                  ))}
                  {note.dietary.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
                {note.inclusions.length ? <p className="mt-2">Inclusions: {note.inclusions.join(", ")}.</p> : null}
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <Link href={`/quotations/${quotation.id}/plan/stay?change=${seg.position}#stay-${seg.position}`} className={buttonClass("secondary")}>
                    Choose a different hotel
                  </Link>
                  <PlacePhotosButton kind="property" id={chosen.propertyId} name={note.property} />
                  <ActionForm action={removeStayAction} className="flex items-center gap-3">
                    <input type="hidden" name="quotationId" value={quotation.id} />
                    <input type="hidden" name="position" value={seg.position} />
                    <SubmitButton variant="ghost">Remove</SubmitButton>
                  </ActionForm>
                </div>
              </div>
            ) : chosen && !note ? (
              <Alert tone="error">The hotel chosen here can no longer be priced. Choose another.</Alert>
            ) : null}

            {showSuggestions ? (
              opts === null || opts === undefined ? (
                <p className="text-sm text-muted">Complete the trip details (nationality, dates, adults) first to see hotels.</p>
              ) : (
                <Suggestions quotation={quotation} position={seg.position} options={opts} dietaryNames={dietaryNames} chosenPropertyId={chosen?.propertyId ?? null} />
              )
            ) : null}
          </Card>
        );
      })}
    </>
  );
}

function Suggestions({ quotation, position, options, dietaryNames, chosenPropertyId }: { quotation: QuotationView; position: number; options: StayOptions; dietaryNames: Record<number, string>; chosenPropertyId: number | null }) {
  const { suggestions, excluded } = options.result;
  const infants = quotation.plan.infants;
  return (
    <div className="flex flex-col gap-4">
      <h3 className="text-sm font-bold uppercase tracking-wider text-muted">Hotels for this stay</h3>
      {suggestions.length === 0 ? (
        <Alert tone="error">No hotel with an active contract can host this party on these dates. Check the dates, or ask Head Office to add rates.</Alert>
      ) : null}
      {suggestions.map((s) => {
        const unsuitable = s.dietary.missing.length > 0;
        return (
          <article key={s.propertyId} className={`rounded-lg border p-4 ${s.propertyId === chosenPropertyId ? "border-brand" : "border-line"} ${unsuitable ? "opacity-80" : ""}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h4 className="text-base font-bold">
                  {s.name} {s.demo ? <StatusBadge status="review" label="Demo" /> : null}
                </h4>
                <p className="text-sm text-muted">
                  {[s.type, s.starRating ? `${s.starRating} star` : null, s.address].filter(Boolean).join(" · ")}
                </p>
                {unsuitable ? (
                  <p className="mt-1 text-sm font-semibold text-brand-ink">Cannot serve: {s.dietary.missing.map((d) => dietaryNames[d] ?? d).join(", ")}</p>
                ) : s.dietary.onRequest.length ? (
                  <p className="mt-1 text-sm text-muted">On request only: {s.dietary.onRequest.map((d) => dietaryNames[d] ?? d).join(", ")}</p>
                ) : options.dietaryIds.length ? (
                  <p className="mt-1 text-sm text-status-confirmed-fg">Serves every dietary need on this trip</p>
                ) : null}
              </div>
              <p className="text-right text-sm">
                <span className="block text-xs text-muted">from, hotel cost</span>
                <span className="text-lg font-extrabold tabular-nums">{formatUsd(s.cheapest.totalUsdCents)}</span>
              </p>
            </div>

            <ActionForm action={chooseStayAction} className="mt-4 flex flex-col gap-4">
              <input type="hidden" name="quotationId" value={quotation.id} />
              <input type="hidden" name="position" value={position} />
              <input type="hidden" name="propertyId" value={s.propertyId} />
              <fieldset className="flex flex-col gap-3">
                <legend className="text-sm font-semibold text-ink-2">Room type</legend>
                {s.options.map((o, i) => (
                  <label key={o.roomId} className="flex cursor-pointer gap-3 rounded-md border border-line p-3 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-tint">
                    <input type="radio" name="roomId" value={o.roomId} defaultChecked={i === 0} className="mt-1 h-4 w-4 accent-brand" />
                    <span className="flex-1">
                      <span className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="font-bold">
                          {o.roomName}
                          {o.rooms.length > 1 ? ` × ${o.rooms.length} rooms` : ""}
                        </span>
                        <span className="font-bold tabular-nums">{formatUsd(o.totalUsdCents)}</span>
                      </span>
                      {o.rooms.map((r, ri) => (
                        <span key={ri} className="mt-1 block text-xs text-muted">
                          {o.rooms.length > 1 ? `Room ${ri + 1}: ` : ""}
                          {r.adults} adult{r.adults === 1 ? "" : "s"}
                          {r.childAges.length ? `, children aged ${r.childAges.join(", ")}` : ""}
                          {r.infants ? `, ${r.infants} infant${r.infants === 1 ? "" : "s"}` : ""} ({r.price.occupancy}). Tax {r.price.contract.taxIncluded === null ? "not stated" : r.price.contract.taxIncluded ? "included" : "not included"}; service charge {r.price.contract.serviceChargeIncluded === null ? "not stated" : r.price.contract.serviceChargeIncluded ? "included" : "not included"}.
                          {r.price.explain.length ? (
                            <span className="mt-0.5 block text-ink-2">
                              {r.price.explain.map((x) => (
                                <span key={x} className="block">
                                  {x}
                                </span>
                              ))}
                            </span>
                          ) : null}
                          {[...r.price.warnings, ...r.price.restrictions].map((x) => (
                            <span key={x} className="mt-0.5 block font-semibold text-brand-ink">
                              {x}
                            </span>
                          ))}
                        </span>
                      ))}
                    </span>
                  </label>
                ))}
              </fieldset>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
                  Extra beds (optional, Single or Double rooms only)
                  <select name="extraBeds" defaultValue="0" className="h-11 rounded-md border border-line-input bg-surface px-3 text-sm font-normal">
                    <option value="0">None</option>
                    <option value="1">1 extra bed</option>
                    <option value="2">2 extra beds</option>
                  </select>
                </label>
                {infants > 0 ? (
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 self-end text-sm">
                    <input type="checkbox" name="babyCot" className="h-5 w-5 accent-brand" disabled={s.babyCot === "NOT_AVAILABLE"} />
                    <span>
                      <span className="font-semibold">Baby cot for the infant{infants > 1 ? "s" : ""}</span>
                      <span className="block text-xs text-muted">{s.babyCot ? words(s.babyCot) : "availability not stated"}</span>
                    </span>
                  </label>
                ) : null}
              </div>

              {s.inclusions.length ? (
                <fieldset className="flex flex-col gap-2">
                  <legend className="text-sm font-semibold text-ink-2">Inclusions offered by this hotel (choose any)</legend>
                  {s.inclusions.map((inc) => (
                    <label key={inc.id} className="flex cursor-pointer items-center gap-3 text-sm">
                      <input type="checkbox" name="inclusionId" value={inc.id} className="h-5 w-5 accent-brand" />
                      <span>
                        {inc.name} <span className="text-muted">{inc.costCents === null ? "(no extra cost)" : `(${formatUsd(inc.costCents)}, its own line on the bill)`}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
              ) : null}
              <div>
                <SubmitButton>{s.propertyId === chosenPropertyId ? "Update this hotel" : "Choose this hotel"}</SubmitButton>
              </div>
            </ActionForm>
          </article>
        );
      })}
      {excluded.length ? (
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold text-ink-2">{excluded.length} hotel{excluded.length === 1 ? "" : "s"} left out, and why</summary>
          <ul className="mt-2 flex flex-col gap-1 text-muted">
            {excluded.map((e) => (
              <li key={e.propertyId}>
                <strong className="text-ink-2">{e.name}:</strong> {e.reason}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
