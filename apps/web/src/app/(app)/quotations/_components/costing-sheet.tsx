"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Alert, Card } from "@/components/ui/layout";
import { computeSheet, emptyDay, sheetIssues, sheetLines, SHEET_LIMITS, type Issue, type Sheet } from "@/modules/quotation";
import { formatUsd } from "@/modules/shared";
import { saveSheetAction, switchPricingBasisAction } from "../sheet-actions";
import { Calc, km2, n0, n2, NumInput, SELECT, SectionTitle, TextInput } from "./sheet-fields";
import { AttractionPicker, DistanceHelper, HotelPicker } from "./sheet-pickers";
import { StandingRates, TransportGrid, type Lookups, type Update } from "./sheet-transport";

type Props = {
  id: number;
  initial: Sheet;
  /** The sheet is what prices the quotation and the viewer may change it. */
  editable: boolean;
  basis: "PLAN" | "SHEET";
  /** Made just now from the plan; nothing is saved until the Manager prices the quotation on the sheet. */
  derived: boolean;
  frozen: boolean;
  /** The viewer may switch what prices the quotation. */
  canSwitch: boolean;
  persons: number;
  /** Distance a Manager added to the whole trip in review; counted in the kilometres. */
  extraKm: { km: number; note: string | null };
  /** The children's ages: they pay the child price. */
  childAges: number[];
  tripType: string;
  nationality: string | null;
  startDate: string | null;
  lookups: Lookups;
  /** The trip-detail problems the plan reports (guests, dates), shown with the sheet's own. */
  tripIssues: Issue[];
};

type Save = { state: "idle" } | { state: "saving" } | { state: "saved"; at: Date } | { state: "error"; message: string };

const TH = "px-1 py-2 text-left text-[11px] font-bold uppercase tracking-wider text-muted";
const TD = "px-1 py-1 align-middle";

export function CostingSheet({ id, initial, editable, basis, derived, frozen, canSwitch, persons, extraKm, childAges, tripType, nationality, startDate, lookups, tripIssues }: Props) {
  const router = useRouter();
  const [sheet, setSheet] = useState<Sheet>(initial);
  const [save, setSave] = useState<Save>({ state: "idle" });
  const [pickerRow, setPickerRow] = useState<number | null>(null);
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);

  // Every change goes through here: the screen recalculates at once, and a moment after the last change the whole sheet
  // goes to the server, which validates it and prices the quotation from it.
  const sheetRef = useRef(sheet);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const update: Update = (change) => {
    const next = structuredClone(sheetRef.current);
    change(next);
    sheetRef.current = next;
    setSheet(next);
    if (!editable) return;
    setSave({ state: "saving" });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        const r = await saveSheetAction(id, sheetRef.current);
        setSave(r.ok ? { state: "saved", at: new Date() } : { state: "error", message: r.message });
      } catch {
        setSave({ state: "error", message: "Could not reach the server. Your changes are still on this screen; keep the page open and try again." });
      }
    }, 700);
  };

  const options = useMemo(() => ({ persons, transport: tripType !== "ACCOMMODATION_ONLY", accommodation: tripType !== "TRANSPORT_ONLY", extraKm: extraKm.km }), [persons, tripType, extraKm.km]);
  const result = useMemo(() => computeSheet(sheet, options), [sheet, options]);
  const children = childAges.length;
  const pricing = useMemo(() => sheetLines(result, sheet, { persons, children }), [result, sheet, persons, children]);
  const issues = useMemo(() => sheetIssues(sheet, result, { persons, tripType, children }), [sheet, result, persons, tripType, children]);
  const selected = result.selected;
  const date = startDate ?? new Date().toISOString().slice(0, 10);

  async function switchBasis(to: "PLAN" | "SHEET") {
    setSwitching(true);
    setSwitchError(null);
    const r = await switchPricingBasisAction(id, to);
    setSwitching(false);
    if (!r.ok) return setSwitchError(r.message);
    router.refresh();
  }

  const row = (i: number, change: (d: Sheet["days"][number]) => void) => update((s) => change(s.days[i]!));
  const atLimit = sheet.days.length >= SHEET_LIMITS.days;

  return (
    <div className="flex flex-col gap-6">
      {frozen ? (
        <Alert tone="success">This quotation is locked. The sheet below is what it was priced on.</Alert>
      ) : basis === "SHEET" ? (
        <Alert tone="info">
          This sheet prices the quotation. The Agent sees the lines, never the sheet.{" "}
          {canSwitch && editable ? (
            <button type="button" disabled={switching} onClick={() => switchBasis("PLAN")} className="font-semibold underline">
              Go back to pricing on the plan
            </button>
          ) : null}
        </Alert>
      ) : (
        <Alert tone="info">
          {derived ? "This is how the plan would be costed in the sheet, with today's rates. " : "This sheet is not pricing the quotation: the plan is. "}
          {canSwitch ? "Nothing changes until you price the quotation on the sheet." : "You can look at it here. You can price it on the sheet once the Agent submits it to you for review, or when it is your own Draft."}{" "}
          {canSwitch ? (
            <Button disabled={switching} onClick={() => switchBasis("SHEET")} className="ml-1 h-9 px-4">
              {switching ? "Switching…" : "Price this quotation on the sheet"}
            </Button>
          ) : null}
        </Alert>
      )}
      {switchError ? <Alert tone="error">{switchError}</Alert> : null}

      <SummaryBar selectedName={selected?.name ?? null} perPersonCents={pricing.perPersonCents} perChildCents={pricing.perChildCents} totalCents={pricing.totalCents} persons={persons} save={save} editable={editable} planBasis={basis === "PLAN"} markup={pricing.effectiveMarkupPercent} />

      {options.accommodation ? (
        <section aria-labelledby="programme">
          <SectionTitle title="Programme and hotels" hint="One row per day. Rates are US dollars per night for the room (a double room is shared by two); meals are per person." />
          <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full min-w-[60rem] border-collapse" id="programme">
              <thead>
                <tr>
                  <th className={`${TH} w-24`}>Day</th>
                  <th className={`${TH} min-w-[12rem]`}>Hotel</th>
                  <th className={`${TH} w-20 text-right`}>Km</th>
                  <th className={`${TH} w-20 text-right`}>SGL</th>
                  <th className={`${TH} w-20 text-right`}>DBL</th>
                  <th className={`${TH} w-20 text-right`}>TPL</th>
                  <th className={`${TH} w-20 text-right`} title="What one child adds to the room each night">Child</th>
                  <th className={`${TH} w-16 text-right`}>B</th>
                  <th className={`${TH} w-16 text-right`}>L</th>
                  <th className={`${TH} w-16 text-right`}>D</th>
                  <th className={`${TH} w-24 text-right`}>Guide room (LKR)</th>
                  <th className={`${TH} w-28`} />
                </tr>
              </thead>
              <tbody>
                {sheet.days.map((d, i) => (
                  <tr key={i} className="border-t border-divider">
                    <td className={TD}>
                      <TextInput label={`Day label, row ${i + 1}`} value={d.label} placeholder={`Day ${i + 1}`} disabled={!editable} onChange={(v) => row(i, (x) => void (x.label = v))} />
                    </td>
                    <td className={TD}>
                      <TextInput label={`Hotel, row ${i + 1}`} value={d.hotel} placeholder="Hotel" disabled={!editable} onChange={(v) => row(i, (x) => { x.hotel = v; x.propertyId = null; x.roomId = null; x.master = null; })} />
                      {d.source ? <span className="block truncate px-2 text-[11px] text-muted" title={d.source}>{d.source}</span> : null}
                    </td>
                    {(["km", "sgl", "dbl", "tpl", "child", "breakfast", "lunch", "dinner", "guideAccomLkr"] as const).map((k) => (
                      <td key={k} className={TD}>
                        <NumInput
                          label={`${k === "guideAccomLkr" ? "Guide room" : k}, row ${i + 1}`}
                          value={d[k]}
                          disabled={!editable}
                          tint={(k === "sgl" || k === "dbl" || k === "tpl" || k === "child") && d.master !== null && d.master[k] !== d[k]}
                          title={(k === "sgl" || k === "dbl" || k === "tpl" || k === "child") && d.master !== null && d.master[k] !== d[k] ? `Typed over. Master data: ${n2(d.master[k])}` : undefined}
                          onChange={(v) => row(i, (x) => void (x[k] = v))}
                        />
                      </td>
                    ))}
                    <td className={`${TD} whitespace-nowrap text-right`}>
                      {editable ? (
                        <>
                          <button type="button" aria-label={`Find rates for row ${i + 1}`} onClick={() => setPickerRow(pickerRow === i ? null : i)} className="rounded px-1.5 py-1 text-xs font-semibold text-link hover:bg-brand-tint">
                            Rates
                          </button>
                          <button type="button" aria-label={`Copy row ${i + 1}`} disabled={atLimit} onClick={() => update((s) => void s.days.splice(i + 1, 0, structuredClone(s.days[i]!)))} className="rounded px-1.5 py-1 text-xs font-semibold text-muted hover:bg-brand-tint disabled:opacity-40">
                            Copy
                          </button>
                          <button type="button" aria-label={`Remove row ${i + 1}`} onClick={() => update((s) => void s.days.splice(i, 1))} className="rounded px-1.5 py-1 text-xs font-semibold text-muted hover:bg-brand-tint hover:text-brand-ink">
                            ✕
                          </button>
                        </>
                      ) : null}
                    </td>
                  </tr>
                ))}
                {!sheet.days.length ? (
                  <tr>
                    <td colSpan={12} className="px-3 py-6 text-center text-sm text-muted">
                      No days yet. {editable ? "Add a day below, then fill in the hotel and its rates (or use Rates to read them from master data)." : ""}
                    </td>
                  </tr>
                ) : null}
              </tbody>
              <tfoot>
                {extraKm.km > 0 ? (
                  <tr className="border-t border-divider text-sm">
                    <td className="px-2 py-2" colSpan={2}>
                      <span className="font-semibold">Extra distance added in review</span>
                      <span className="ml-2 rounded-full bg-brand-tint px-2 py-0.5 text-xs font-semibold text-brand-ink">From the review</span>
                      {extraKm.note ? <span className="ml-2 text-xs text-muted">{extraKm.note}</span> : null}
                    </td>
                    <td className="px-1 py-2 text-right tabular-nums">{km2(extraKm.km)}</td>
                    <td className="px-2 py-2 text-xs text-muted" colSpan={9}>
                      Counted in the total kilometres below. Change it in the review panel on the quotation.
                    </td>
                  </tr>
                ) : null}
                <tr className="border-t-2 border-line bg-page/60 text-sm font-bold">
                  <td className="px-2 py-2" colSpan={2}>Total</td>
                  <td className="px-1 py-2 text-right tabular-nums">{km2(result.totalKm)}</td>
                  <td className="px-1 py-2 text-right tabular-nums">{n2(result.rooms.sglTotal)}</td>
                  <td className="px-1 py-2 text-right tabular-nums">{n2(result.rooms.dblTotal)}</td>
                  <td className="px-1 py-2 text-right tabular-nums">{n2(result.rooms.tplTotal)}</td>
                  <td className="px-1 py-2 text-right tabular-nums">{n2(result.rooms.childRoomTotal)}</td>
                  <td className="px-1 py-2 text-right tabular-nums">{n2(result.rooms.breakfastTotal)}</td>
                  <td className="px-1 py-2 text-right tabular-nums">{n2(result.rooms.lunchTotal)}</td>
                  <td className="px-1 py-2 text-right tabular-nums">{n2(result.rooms.dinnerTotal)}</td>
                  <td className="px-1 py-2 text-right tabular-nums">{n0(result.guideAccomLkr)}</td>
                  <td />
                </tr>
                <tr className="text-sm">
                  <td className="px-2 py-2 font-semibold" colSpan={2}>Per person (room shared by 1, 2, 3)</td>
                  <td />
                  <td className="px-1 py-2 text-right tabular-nums">{n2(result.rooms.sglTotal)}</td>
                  <td className="px-1 py-2 text-right tabular-nums">{n2(result.rooms.dblTotal / 2)}</td>
                  <td className="px-1 py-2 text-right tabular-nums">{n2(result.rooms.tplTotal / 3)}</td>
                  <td className="px-1 py-2 text-right tabular-nums">{n2(result.rooms.childRoomTotal)}</td>
                  <td className="px-2 py-2 text-right text-xs font-semibold text-muted" colSpan={3}>meals {n2(result.rooms.mealsPp)}</td>
                  <td colSpan={2} />
                </tr>
                <tr className="bg-page/60 text-sm font-bold">
                  <td className="px-2 py-2" colSpan={2}>Total per person, with meals</td>
                  <td />
                  <td className="px-1 py-2 text-right tabular-nums">{n2(result.rooms.sglPp)}</td>
                  <td className="px-1 py-2 text-right tabular-nums">{n2(result.rooms.dblPp)}</td>
                  <td className="px-1 py-2 text-right tabular-nums">{n2(result.rooms.tplPp)}</td>
                  <td className="px-1 py-2 text-right tabular-nums">{n2(result.rooms.childPp)}</td>
                  <td colSpan={5} className="px-2 py-2 text-right text-xs font-semibold text-muted">
                    Single supplement {n2(result.rooms.singleSupplement)} · triple reduction {n2(result.rooms.tripleReduction)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
          {editable ? (
            <div className="mt-3 flex flex-col gap-3">
              <div>
                <Button variant="secondary" disabled={atLimit} onClick={() => update((s) => void s.days.push(emptyDay(`Day ${s.days.length + 1}`)))} className="h-9 px-3">
                  Add a day
                </Button>
                {atLimit ? <span className="ml-3 text-xs text-muted">The sheet holds up to {SHEET_LIMITS.days} days.</span> : null}
              </div>
              {pickerRow !== null && sheet.days[pickerRow] ? (
                <HotelPicker
                  key={pickerRow}
                  row={sheet.days[pickerRow]!}
                  index={pickerRow}
                  startDate={startDate}
                  nationality={nationality}
                  childAges={childAges}
                  lookups={lookups}
                  onUse={(fill) => row(pickerRow, (x) => Object.assign(x, fill))}
                  onClose={() => setPickerRow(null)}
                />
              ) : null}
              <DistanceHelper lookups={lookups} rows={sheet.days.length} onUse={(i, km) => row(i, (x) => void (x.km = km))} />
            </div>
          ) : null}
        </section>
      ) : null}

      {options.transport ? (
        <section aria-labelledby="transport">
          <SectionTitle title="Transport" hint="One column per vehicle option. Type over any figure, as in Excel; the ↺ goes back to the formula." />
          <div className="mb-4 rounded-lg border border-line bg-surface p-4">
            <StandingRates sheet={sheet} update={update} editable={editable} autoDays={sheet.days.length} />
          </div>
          <TransportGrid sheet={sheet} result={result} update={update} editable={editable} lookups={lookups} date={date} persons={persons} childCount={children} />
        </section>
      ) : null}

      <section aria-labelledby="entrance">
        <SectionTitle title="Entrance fees" hint="Per person. Places from Step 6 come in by themselves (change them there); type your own in rupees (divided by the line's rate, or the sheet's) or dollars." />
        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full min-w-[40rem] border-collapse" id="entrance">
            <thead>
              <tr>
                <th className={`${TH} min-w-[12rem]`}>Attraction</th>
                <th className={`${TH} w-28 text-right`}>Amount</th>
                <th className={`${TH} w-24`}>In</th>
                <th className={`${TH} w-28 text-right`}>Rate (LKR/USD)</th>
                <th className={`${TH} w-28 text-right`}>USD</th>
                <th className={`${TH} w-12`} />
              </tr>
            </thead>
            <tbody>
              {sheet.entrance.map((e, i) => (
                <tr key={i} className="border-t border-divider">
                  {e.fromPlan ? (
                    <>
                      <td className={TD}>
                        <span className="text-sm font-semibold">{e.label}</span>
                        <span className="ml-2 rounded-full bg-brand-tint px-2 py-0.5 text-xs font-semibold text-brand-ink">From the plan</span>
                      </td>
                      <td className={`${TD} text-right text-sm tabular-nums`}>{n2(e.amount)}</td>
                      <td className={`${TD} text-sm text-muted`}>Dollars</td>
                      <td className={TD} />
                      <td className={TD}>
                        <Calc>{n2(result.entrance.lines[i]?.usd ?? 0)}</Calc>
                      </td>
                      <td className={TD} />
                    </>
                  ) : (
                    <>
                  <td className={TD}>
                    <TextInput label={`Attraction, line ${i + 1}`} value={e.label} placeholder="Attraction" disabled={!editable} onChange={(v) => update((s) => void (s.entrance[i]!.label = v))} />
                  </td>
                  <td className={TD}>
                    <NumInput label={`Amount, line ${i + 1}`} value={e.amount} disabled={!editable} onChange={(v) => update((s) => void (s.entrance[i]!.amount = v))} />
                  </td>
                  <td className={TD}>
                    <select aria-label={`Currency, line ${i + 1}`} value={e.currency} disabled={!editable} onChange={(ev) => update((s) => void (s.entrance[i]!.currency = ev.target.value as "USD" | "LKR"))} className={`${SELECT} w-full`}>
                      <option value="LKR">Rupees</option>
                      <option value="USD">Dollars</option>
                    </select>
                  </td>
                  <td className={TD}>
                    <NumInput label={`Rate, line ${i + 1}`} value={e.rate ?? 0} placeholder={String(sheet.usdToLkr)} min={0} disabled={!editable || e.currency === "USD"} onChange={(v) => update((s) => void (s.entrance[i]!.rate = v > 0 ? v : null))} />
                  </td>
                  <td className={TD}>
                    <Calc>{n2(result.entrance.lines[i]?.usd ?? 0)}</Calc>
                  </td>
                  <td className={TD}>
                    {editable ? (
                      <button type="button" aria-label={`Remove entrance line ${i + 1}`} onClick={() => update((s) => void s.entrance.splice(i, 1))} className="rounded px-1.5 py-1 text-xs font-semibold text-muted hover:bg-brand-tint hover:text-brand-ink">
                        ✕
                      </button>
                    ) : null}
                  </td>
                    </>
                  )}
                </tr>
              ))}
              {!sheet.entrance.length ? (
                <tr>
                  <td colSpan={6} className="px-3 py-4 text-center text-sm text-muted">
                    No entrance fees.
                  </td>
                </tr>
              ) : null}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-line bg-page/60 text-sm font-bold">
                <td className="px-2 py-2" colSpan={4}>
                  Total per person
                </td>
                <td className="px-1 py-2 text-right tabular-nums">{n2(result.entrance.total)}</td>
                <td />
              </tr>
              <tr className="text-sm">
                <td className="px-2 py-2 font-semibold" colSpan={3}>
                  Multiplied by <span className="font-normal text-muted">(1 means no tax added here)</span>
                </td>
                <td className="px-1 py-2">
                  <NumInput label="Entrance multiplier" value={sheet.entranceFactor} placeholder="1" disabled={!editable} onChange={(v) => update((s) => void (s.entranceFactor = v))} />
                </td>
                <td className="px-1 py-2 text-right font-bold tabular-nums">{n2(result.entrance.withFactor)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        {editable ? (
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <Button variant="secondary" disabled={sheet.entrance.length >= SHEET_LIMITS.entrance} onClick={() => update((s) => void s.entrance.push({ label: "", amount: 0, currency: "LKR", rate: null, attractionId: null, fromPlan: null }))} className="h-9 px-3">
              Add a line
            </Button>
            <AttractionPicker lookups={lookups} nationality={nationality} date={date} persons={persons} onAdd={(line) => update((s) => void s.entrance.push(line))} />
          </div>
        ) : null}
      </section>

      <section aria-labelledby="pricing">
        <SectionTitle title="Markup, tax and rooming" />
        <div className="grid gap-x-8 gap-y-6 rounded-lg border border-line bg-surface p-4 lg:grid-cols-3">
          <fieldset className="flex flex-col gap-4">
            <legend className="mb-3 text-sm font-extrabold">Cost and markup</legend>
            <Field label="Others per person" unit="USD" hint="Any other cost per guest that is not listed above.">
              <NumInput label="Others per person" value={sheet.othersPp} disabled={!editable} onChange={(v) => update((s) => void (s.othersPp = v))} />
            </Field>
            <Field label="Markup" unit="% of the cost per person">
              <NumInput label="Markup percent" value={sheet.markupPercent} max={500} disabled={!editable} onChange={(v) => update((s) => void (s.markupPercent = v))} />
            </Field>
            <Field label="Fixed markup" unit="USD per person">
              <NumInput label="Fixed markup" value={sheet.markupFixed} disabled={!editable} onChange={(v) => update((s) => void (s.markupFixed = v))} />
            </Field>
            {children > 0 ? (
              <>
                <Field label="Child: share of meals" unit="%" hint={`Of the meals typed above, for ${children} child${children === 1 ? "" : "ren"}.`}>
                  <NumInput label="Child share of meals" value={sheet.childMealsPercent} max={100} placeholder="0" disabled={!editable} onChange={(v) => update((s) => void (s.childMealsPercent = v))} />
                </Field>
                <Field label="Child: share of entrance fees" unit="%" hint="Of the adult fee.">
                  <NumInput label="Child share of entrance fees" value={sheet.childEntrancePercent} max={100} placeholder="0" disabled={!editable} onChange={(v) => update((s) => void (s.childEntrancePercent = v))} />
                </Field>
              </>
            ) : null}
          </fieldset>

          <fieldset className="flex flex-col gap-4">
            <legend className="mb-3 text-sm font-extrabold">Taxes</legend>
            <Field label="VAT on transport" unit="%">
              <NumInput label="VAT on transport" value={sheet.vatTransportPercent} max={100} disabled={!editable} onChange={(v) => update((s) => void (s.vatTransportPercent = v))} />
            </Field>
            <Field label="VAT on markup" unit="%">
              <NumInput label="VAT on markup" value={sheet.vatMarkupPercent} max={100} disabled={!editable} onChange={(v) => update((s) => void (s.vatMarkupPercent = v))} />
            </Field>
          </fieldset>

          <fieldset className="flex flex-col gap-4">
            <legend className="mb-3 text-sm font-extrabold">Rooms and tour leader</legend>
            <Field label="Guests in single rooms" unit={`of ${persons} paying`} hint="Each pays the single supplement.">
              <NumInput label="Guests in single rooms" value={sheet.singles} disabled={!editable} onChange={(v) => update((s) => void (s.singles = Math.round(v)))} />
            </Field>
            <Field label="Guests sharing a triple" unit={`of ${persons} paying`} hint="Each gets the triple reduction.">
              <NumInput label="Guests in triple rooms" value={sheet.triples} disabled={!editable} onChange={(v) => update((s) => void (s.triples = Math.round(v)))} />
            </Field>
            <label className="flex items-start gap-2 text-sm font-semibold">
              <input type="checkbox" checked={sheet.includeTourLeader} disabled={!editable} onChange={(e) => update((s) => void (s.includeTourLeader = e.target.checked))} className="mt-1 h-4 w-4 accent-brand" />
              <span>
                Add the tour leader&apos;s share to the price
                <span className="block text-xs font-normal text-muted">The leader&apos;s single room and entrance fees, shared across the group.</span>
              </span>
            </label>
          </fieldset>
        </div>
        <label className="mt-3 flex flex-col gap-1 text-xs font-semibold text-muted">
          Notes on this costing (not shown to the client)
          <textarea value={sheet.notes} disabled={!editable} maxLength={1000} rows={2} onChange={(e) => update((s) => void (s.notes = e.target.value))} className="w-full rounded-md border border-line-input bg-surface p-2 text-sm font-normal text-ink focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand disabled:border-transparent disabled:bg-transparent" />
        </label>
      </section>

      {pricing.lines.length ? (
        <section aria-labelledby="quote">
          <SectionTitle title="What the client is quoted" hint="The markup and its VAT are built into each line." />
          <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full min-w-[32rem] border-collapse text-sm">
              <thead>
                <tr>
                  <th className={TH}>Item</th>
                  <th className={`${TH} text-right`}>Guests</th>
                  <th className={`${TH} text-right`}>Cost</th>
                  <th className={`${TH} text-right`}>Quoted</th>
                </tr>
              </thead>
              <tbody>
                {pricing.lines.map((l) => (
                  <tr key={l.key} className="border-t border-divider">
                    <td className="px-2 py-2">
                      {l.label}
                      {l.detail ? <span className="block text-xs text-muted">{l.detail}</span> : null}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{l.quantity}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{formatUsd(l.costCents)}</td>
                    <td className="px-2 py-2 text-right font-semibold tabular-nums">{formatUsd(l.sellCents)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-line bg-page/60 font-extrabold">
                  <td className="px-2 py-2" colSpan={2}>
                    Total
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">{formatUsd(pricing.costCents)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{formatUsd(pricing.totalCents)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      ) : null}

      {issues.length || tripIssues.length ? (
        <Card title={issues.some((i) => i.severity === "error") || tripIssues.some((i) => i.severity === "error") ? "To fix before this can be sent" : "Worth a look"}>
          <ul className="flex flex-col gap-2">
            {[...tripIssues.map((i) => ({ severity: i.severity, message: i.message })), ...issues].map((i) => (
              <li key={`${i.severity}|${i.message}`} className={`rounded-md border px-3 py-2 text-sm ${i.severity === "error" ? "border-brand/40 bg-brand-tint text-brand-ink" : "border-line bg-page text-ink-2"}`}>
                <span className="font-bold">{i.severity === "error" ? "Required: " : "Note: "}</span>
                {i.message}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}

/** A label, the number with its unit beside it, and a line of help: the unit stays next to the figure it belongs to. */
function Field({ label, unit, hint, children }: { label: string; unit: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
      {label}
      <span className="flex items-center gap-2">
        <span className="w-28 shrink-0">{children}</span>
        <span className="font-normal">{unit}</span>
      </span>
      {hint ? <span className="font-normal">{hint}</span> : null}
    </label>
  );
}

function SummaryBar({ selectedName, perPersonCents, perChildCents, totalCents, persons, save, editable, planBasis, markup }: { selectedName: string | null; perPersonCents: number; perChildCents: number; totalCents: number; persons: number; save: Save; editable: boolean; planBasis: boolean; markup: number }) {
  return (
    <div className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-x-8 gap-y-2 rounded-lg border border-line bg-surface px-4 py-3 shadow-sm">
      <div>
        <div className="text-[11px] font-bold uppercase tracking-wider text-muted">Selling price per adult{selectedName ? `, ${selectedName}` : ""}</div>
        <div className="text-2xl font-extrabold tabular-nums">{formatUsd(perPersonCents)}</div>
        {perChildCents ? <div className="text-xs text-muted">Per child {formatUsd(perChildCents)}</div> : null}
      </div>
      <div>
        <div className="text-[11px] font-bold uppercase tracking-wider text-muted">Quotation total{persons ? `, ${persons} guest${persons === 1 ? "" : "s"}` : ""}</div>
        <div className="text-2xl font-extrabold tabular-nums">{formatUsd(totalCents)}</div>
      </div>
      <div className="text-xs text-muted">
        <div>Markup {markup}%</div>
        <div role="status" aria-live="polite" className={save.state === "error" ? "font-semibold text-brand-ink" : ""}>
          {!editable
            ? planBasis
              ? "Not pricing the quotation"
              : "Read only"
            : save.state === "saving"
              ? "Saving…"
              : save.state === "saved"
                ? `Saved ${save.at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`
                : save.state === "error"
                  ? save.message
                  : "Changes save as you type"}
        </div>
      </div>
    </div>
  );
}
