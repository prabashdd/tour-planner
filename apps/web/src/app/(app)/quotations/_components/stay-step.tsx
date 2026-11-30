import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Alert, Card } from "@/components/ui/layout";
import { StatusBadge } from "@/components/status-badge";
import { SubmitButton } from "@/components/ui/submit-button";
import { buttonClass } from "@/components/ui/button";
import { HotelWebsiteButton } from "@/components/hotel-website-button";
import { hotelWebsiteLinks } from "@/modules/masterdata/server";
import { formatUsd } from "@/modules/shared";
import { hotelBand } from "@/modules/quotation";
import type { QuotationView, StayOptions } from "@/modules/quotation/server";
import { chooseStayAction, removeStayAction, setStayMealPlanAction } from "../actions";
import { HotelFilter } from "./hotel-filter";
import { HotelPicker } from "./hotel-picker";
import { shortDate } from "./quote-view";

const words = (v: string) => v.replaceAll("_", " ").toLowerCase();

/** ADR 0073: for an Agent the hotel rates are shown as a price band ($, $$, $$$), from what a room costs per room per night. */
type Bands = { low: number; mid: number; nights: number } | null;
const bandFor = (b: NonNullable<Bands>, totalCents: number, rooms: number) => hotelBand(Math.round(totalCents / (Math.max(1, rooms) * Math.max(1, b.nights))), b.low, b.mid);

/** `mealPlan` is the plan code of every night of the stay, or "" when the nights differ. */
type Segment = { position: number; destinationName: string; checkIn: string; checkOut: string; nights: number; mealPlan: string };

const STAR_WORDS: Record<string, string> = { "1": "1 Star", "2": "2 Star", "3": "3 Star", "4": "4 Star", "5": "5 Star", nc: "Non-Classified" };

/** What the filter asks for, in words: "Hotel, 4 Star or 5 Star". */
function filterWords(filter: HotelFilterState): string {
  const name = filter.categories.find((c) => c.id === filter.cat)?.name ?? "hotel";
  return filter.stars.length ? `${name}, ${filter.stars.map((s) => STAR_WORDS[s] ?? s).join(" or ")}` : name;
}

/** The address parts that carry the filter and what the page was showing, for a form that posts and comes back to the same view. */
function filterQuery(filter: HotelFilterState): string {
  const q = new URLSearchParams(filter.keep);
  if (filter.cat) q.set("cat", String(filter.cat));
  for (const s of filter.stars) q.append("star", s);
  return q.toString();
}

/** The category and star categories the hotels are narrowed to (ADR 0045), and what the filter form needs. */
export type HotelFilterState = { categories: { id: number; name: string }[]; hotelTypeId: number | null; cat: number | null; stars: string[]; keep: Record<string, string>; active: boolean };

/** The "other hotels" search of Step 3: what was asked for one stay, the destinations with rated hotels, and the hotels found. */
export type OtherHotels = { position: number; text: string; areaId: number | null; options: StayOptions | null; areas: { id: number; name: string; hotels: number }[] };

/** Step 3: a hotel and room for each destination, with the child rule applied and why shown before the Agent confirms (FR-3.6). */
export function StayStep({
  quotation,
  segments,
  options,
  changing,
  dietaryNames,
  others,
  mealPlans,
  filter,
  bandLimits = null,
}: {
  /** An Agent's page: the price band limits (US$ per room per night), so hotels show a band instead of a rate (ADR 0073). */
  bandLimits?: { low: number; mid: number } | null;
  quotation: QuotationView;
  segments: Segment[];
  options: Map<number, StayOptions | null>;
  changing: number | null;
  dietaryNames: Record<number, string>;
  others: OtherHotels;
  mealPlans: { code: string; name: string }[];
  filter: HotelFilterState;
}) {
  const { plan, priced } = quotation;
  return (
    <>
      <Alert tone="info">
        Choose a hotel and room for every destination. The hotels of the destination come first; any other hotel that has rates can be found with the search under them. Hotels are suggested for your dates, the guest&apos;s nationality, the group and its dietary needs; rooms are split for the party (pairs share a Double, a single adult takes a Single). Choose the meal plan for each hotel first: the prices shown are for that plan.
      </Alert>
      <HotelFilter action={`/quotations/${quotation.id}/plan/stay`} categories={filter.categories} hotelTypeId={filter.hotelTypeId} cat={filter.cat} stars={filter.stars} keep={filter.keep} />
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
            <ActionForm action={setStayMealPlanAction} className="mb-5 flex flex-wrap items-end gap-3">
              <input type="hidden" name="quotationId" value={quotation.id} />
              <input type="hidden" name="position" value={seg.position} />
              <input type="hidden" name="query" value={filterQuery(filter)} />
              <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
                Meal plan{seg.nights > 1 ? ` for all ${seg.nights} nights here` : ""}
                <select name="mealPlan" defaultValue={seg.mealPlan} className="h-11 min-w-56 rounded-md border border-line-input bg-surface px-3 text-sm font-normal">
                  {seg.mealPlan === "" ? <option value="">Differs by night: choose one for all</option> : null}
                  {mealPlans.map((m) => (
                    <option key={m.code} value={m.code}>
                      {m.name} ({m.code})
                    </option>
                  ))}
                </select>
              </label>
              <SubmitButton variant="secondary" pendingLabel="Saving…">
                Set meal plan
              </SubmitButton>
            </ActionForm>
            {chosen && note ? (
              <div className="mb-4 rounded-lg border border-status-confirmed-fg/30 bg-status-confirmed-bg/40 p-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-base font-bold">{note.property}</p>
                    <p className="text-muted">
                      {note.hotelDestination ? `In ${note.hotelDestination}, not ${seg.destinationName}. ` : ""}
                      {note.roomType}
                      {note.rooms.length > 1 ? `, ${note.rooms.length} rooms` : ""}. Tax {note.taxIncluded === null ? "not stated" : note.taxIncluded ? "included" : "not included"}; service charge {note.serviceChargeIncluded === null ? "not stated" : note.serviceChargeIncluded ? "included" : "not included"}.
                    </p>
                  </div>
                  <p className="text-lg font-extrabold tabular-nums">{quotation.agentView ? (quotation.agentView.hotelBands.find((b) => b.position === seg.position)?.band ?? "") : formatUsd(total)}</p>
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
                  <HotelWebsiteButton propertyId={chosen.propertyId} />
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
                <Suggestions quotation={quotation} position={seg.position} options={opts} dietaryNames={dietaryNames} chosenPropertyId={chosen?.propertyId ?? null} bands={bandLimits ? { ...bandLimits, nights: seg.nights } : null} emptyMessage={filter.active ? `No ${filterWords(filter)} with confirmed rates in ${seg.destinationName} can host this party on these dates. Try another category or star category, or All categories.` : undefined}
                  filtered={filter.active} />
              )
            ) : null}

            {showSuggestions && opts ? (
              <div className="mt-8 flex flex-col gap-4 border-t border-line pt-6">
                <h3 className="text-sm font-bold uppercase tracking-wider text-muted">Another hotel, in any destination</h3>
                <form method="get" action={`/quotations/${quotation.id}/plan/stay`} className="grid gap-3 sm:grid-cols-[1fr_14rem_auto] sm:items-end">
                  <input type="hidden" name="for" value={seg.position} />
                  {changing !== null ? <input type="hidden" name="change" value={changing} /> : null}
                  <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
                    Hotel name
                    <input name="find" defaultValue={others.position === seg.position ? others.text : ""} maxLength={60} placeholder="For example Heritance" className="h-11 rounded-md border border-line-input bg-surface px-3 text-sm font-normal" />
                  </label>
                  <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
                    Destination
                    <select name="area" defaultValue={others.position === seg.position && others.areaId ? String(others.areaId) : ""} className="h-11 rounded-md border border-line-input bg-surface px-3 text-sm font-normal">
                      <option value="">Any destination</option>
                      {others.areas
                        .filter((a) => a.name !== seg.destinationName)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} ({a.hotels})
                          </option>
                        ))}
                    </select>
                  </label>
                  <button type="submit" className={buttonClass("secondary")}>
                    Search hotels
                  </button>
                </form>
                {others.position === seg.position && others.options ? (
                  <Suggestions
                    quotation={quotation}
                    position={seg.position}
                    options={others.options}
                    dietaryNames={dietaryNames}
                    chosenPropertyId={chosen?.propertyId ?? null}
                    title="Hotels found"
                    bands={bandLimits ? { ...bandLimits, nights: seg.nights } : null}
                    emptyMessage={filter.active ? `No ${filterWords(filter)} matches that, or none of them can host this party on these dates. Try All categories, fewer letters or another destination.` : "No hotel with rates matches that, or none of them can host this party on these dates. Try fewer letters or another destination."}
                    outside={seg.destinationName}
                  />
                ) : (
                  <p className="text-sm text-muted">Type part of a hotel&apos;s name, or pick a destination, to see hotels outside {seg.destinationName}. They are priced for the same dates and party.</p>
                )}
              </div>
            ) : null}
          </Card>
        );
      })}
      <div className="flex flex-wrap items-center gap-3 border-t border-divider pt-5">
        <Link href={`/quotations/${quotation.id}/plan/meals`} className={buttonClass("primary")}>
          Save and continue
        </Link>
        <Link href={`/quotations/${quotation.id}/plan/destinations`} className="inline-flex h-11 items-center px-3 text-sm font-semibold text-link hover:text-link-hover">
          Back
        </Link>
        <p className="text-sm text-muted">Each hotel is saved as you choose it. Continue to the Extras & Specials step when every destination has one.</p>
      </div>
    </>
  );
}

async function Suggestions({
  quotation,
  position,
  options,
  dietaryNames,
  chosenPropertyId,
  title = "Hotels for this stay",
  emptyMessage = "No hotel with confirmed rates can host this party on these dates. Check the dates, or ask Head Office to add rates.",
  filtered = false,
  outside,
  bands = null,
}: {
  bands?: Bands;
  quotation: QuotationView;
  position: number;
  options: StayOptions;
  dietaryNames: Record<number, string>;
  chosenPropertyId: number | null;
  title?: string;
  emptyMessage?: string;
  /** A category or star category is chosen: an empty list is then the filter's doing, not a problem with the stay. */
  filtered?: boolean;
  /** The stay's destination, when these hotels are searched outside it: each hotel then says where it is. */
  outside?: string;
}) {
  const { suggestions, excluded } = options.result;
  const infants = quotation.plan.infants;
  // ADR 0042: each hotel offered carries a link to its own website (when it has one), so the Agent can look at it before choosing
  const websites = await hotelWebsiteLinks(suggestions.map((s) => s.propertyId));
  return (
    <div className="flex flex-col gap-4">
      <h3 className="text-sm font-bold uppercase tracking-wider text-muted">{title}</h3>
      {suggestions.length === 0 ? <Alert tone={outside || filtered ? "info" : "error"}>{emptyMessage}</Alert> : null}
      <HotelPicker
        initialId={suggestions.some((s) => s.propertyId === chosenPropertyId) ? chosenPropertyId : null}
        hotels={suggestions.map((s) => {
        const unsuitable = s.dietary.missing.length > 0;
        const label = [s.name, outside ? s.destination : null, s.type, s.starRating ? `${s.starRating} star` : null, bands ? `price ${bandFor(bands, s.cheapest.totalUsdCents, s.cheapest.rooms.length)}` : `from ${formatUsd(s.cheapest.totalUsdCents)}`, s.propertyId === chosenPropertyId ? "chosen" : null, unsuitable ? "cannot serve every dietary need" : null].filter(Boolean).join(" · ");
        const card = (
          <article key={s.propertyId} className={`rounded-lg border p-4 ${s.propertyId === chosenPropertyId ? "border-brand" : "border-line"} ${unsuitable ? "opacity-80" : ""}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h4 className="text-base font-bold">
                  {s.name} {s.demo ? <StatusBadge status="review" label="Demo" /> : null}
                </h4>
                <p className="text-sm text-muted">
                  {[outside ? `In ${s.destination}, not ${outside}` : null, s.type, s.starRating ? `${s.starRating} star` : null, s.address].filter(Boolean).join(" · ")}
                </p>
                {unsuitable ? (
                  <p className="mt-1 text-sm font-semibold text-brand-ink">Cannot serve: {s.dietary.missing.map((d) => dietaryNames[d] ?? d).join(", ")}</p>
                ) : s.dietary.onRequest.length ? (
                  <p className="mt-1 text-sm text-muted">On request only: {s.dietary.onRequest.map((d) => dietaryNames[d] ?? d).join(", ")}</p>
                ) : options.dietaryIds.length ? (
                  <p className="mt-1 text-sm text-status-confirmed-fg">Serves every dietary need on this trip</p>
                ) : null}
                <div className="mt-2">
                  <HotelWebsiteButton propertyId={s.propertyId} href={websites.get(s.propertyId) ?? null} />
                </div>
              </div>
              <p className="text-right text-sm">
                <span className="block text-xs text-muted">{bands ? "price band" : "from, hotel cost"}</span>
                <span className="text-lg font-extrabold tabular-nums">{bands ? bandFor(bands, s.cheapest.totalUsdCents, s.cheapest.rooms.length) : formatUsd(s.cheapest.totalUsdCents)}</span>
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
                        <span className="font-bold tabular-nums">{bands ? bandFor(bands, o.totalUsdCents, o.rooms.length) : formatUsd(o.totalUsdCents)}</span>
                      </span>
                      {o.rooms.map((r, ri) => (
                        <span key={ri} className="mt-1 block text-xs text-muted">
                          {o.rooms.length > 1 ? `Room ${ri + 1}: ` : ""}
                          {r.adults} adult{r.adults === 1 ? "" : "s"}
                          {r.childAges.length ? `, children aged ${r.childAges.join(", ")}` : ""}
                          {r.infants ? `, ${r.infants} infant${r.infants === 1 ? "" : "s"}` : ""} ({r.price.occupancy}). Tax {r.price.terms.taxIncluded === null ? "not stated" : r.price.terms.taxIncluded ? "included" : "not included"}; service charge {r.price.terms.serviceChargeIncluded === null ? "not stated" : r.price.terms.serviceChargeIncluded ? "included" : "not included"}.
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
                        {inc.name} <span className="text-muted">{inc.costCents === null ? "(no extra cost)" : bands ? "(an extra charge)" : `(${formatUsd(inc.costCents)}, its own line on the bill)`}</span>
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
        return { id: s.propertyId, label, card };
      })}
      />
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
