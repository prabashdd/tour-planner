"use client";

import { useState } from "react";
import { OVERRIDE_LABEL, type Overridable, type Sheet, type SheetResult, type SheetVehicle } from "@/modules/quotation";
import { Button } from "@/components/ui/button";
import { vehicleOptionAction } from "../sheet-actions";
import { Calc, km2, n0, n2, NumInput, SELECT, SectionTitle, TextInput } from "./sheet-fields";

export type Lookups = {
  destinations: { id: number; name: string }[];
  mealPlans: { code: string; name: string }[];
  fleet: { vehicleTypeId: number; name: string; maxCapacity: number }[];
  /** Live distances from Google are available: the distance helper offers "Find live". */
  liveDistances?: boolean;
};
export type Update = (change: (sheet: Sheet) => void) => void;

const COL = "min-w-[9rem] px-1 py-1 align-top";
const LABEL = "sticky left-0 z-[1] bg-surface px-2 py-1 text-left text-sm font-semibold text-ink-2 whitespace-nowrap";

function Row({ label, hint, children, tone = "" }: { label: string; hint?: string; children: React.ReactNode; tone?: string }) {
  return (
    <tr className={tone}>
      <th scope="row" className={LABEL}>
        {label}
        {hint ? <span className="block text-[11px] font-normal text-muted">{hint}</span> : null}
      </th>
      {children}
    </tr>
  );
}

/** The standing rates (the sheet's P column): typed once, used by every vehicle option. */
export function StandingRates({ sheet, update, editable, autoDays }: { sheet: Sheet; update: Update; editable: boolean; autoDays: number }) {
  const field = (label: string, key: "dayRateLkr" | "guideRateLkr" | "driverRateLkr" | "assistantRateLkr" | "otherTransportLkr" | "jeepBoatLkr" | "highwayLkr", unit = "LKR") => (
    <label key={key} className="flex flex-col gap-1 text-xs font-semibold text-muted">
      {label}
      <NumInput label={label} value={sheet[key]} disabled={!editable} onChange={(v) => update((s) => void (s[key] = v))} />
      <span className="font-normal">{unit}</span>
    </label>
  );
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
        Trip days
        <NumInput label="Trip days" value={sheet.tripDays} placeholder={String(autoDays)} disabled={!editable} onChange={(v) => update((s) => void (s.tripDays = Math.round(v)))} />
        <span className="font-normal">blank = the {autoDays} day rows</span>
      </label>
      {field("Day rate (big vehicles)", "dayRateLkr", "LKR per day")}
      {field("Chauffeur guide", "guideRateLkr", "LKR per day")}
      {field("Driver bata", "driverRateLkr", "LKR per day")}
      {field("Assistant bata", "assistantRateLkr", "LKR per day")}
      {field("Transport (other)", "otherTransportLkr", "LKR, times the factor per vehicle")}
      {field("Jeep / boat hire", "jeepBoatLkr", "LKR")}
      {field("Airport highway", "highwayLkr", "LKR")}
      <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
        Exchange rate
        <NumInput label="Exchange rate" value={sheet.usdToLkr} min={0.0001} disabled={!editable} onChange={(v) => update((s) => void (s.usdToLkr = v))} />
        <span className="font-normal">LKR per USD</span>
      </label>
    </div>
  );
}

type GridProps = {
  sheet: Sheet;
  result: SheetResult;
  update: Update;
  editable: boolean;
  lookups: Lookups;
  date: string;
  persons: number;
  childCount: number;
};

/** The transport block: one column per vehicle option, rows as in the Excel sheet. */
export function TransportGrid({ sheet, result, update, editable, lookups, date, persons, childCount }: GridProps) {
  const [adding, setAdding] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const cols = result.columns;

  const setOverride = (i: number, key: Overridable, value: number | null) =>
    update((s) => {
      const v = s.vehicles[i]!;
      if (value === null) delete v.overrides[key];
      else v.overrides[key] = value;
    });
  const setVehicle = (i: number, change: (v: SheetVehicle) => void) => update((s) => change(s.vehicles[i]!));

  async function addVehicle() {
    if (!adding) return;
    setBusy(true);
    setMessage(null);
    const r = await vehicleOptionAction({ vehicleTypeId: Number(adding), date, persons });
    setBusy(false);
    if (!r.ok) return setMessage(r.message);
    update((s) => {
      s.vehicles.push(r.value);
      if (!s.selectedVehicleId) s.selectedVehicleId = r.value.id;
    });
    setAdding("");
  }

  /** A formula cell the Manager can type over, like Excel: tinted when overridden, with a way back to the formula. */
  const cell = (i: number, key: Overridable, value: number, flag?: "dayRate" | "guide" | "driver" | "assistant" | "guideAccom") => {
    const v = sheet.vehicles[i]!;
    const overridden = v.overrides[key] !== undefined;
    return (
      <td key={`${v.id}-${key}`} className={COL}>
        <div className="flex items-center gap-1">
          {flag ? (
            <input
              type="checkbox"
              aria-label={`${OVERRIDE_LABEL[key]} applies to ${v.name}`}
              checked={v.uses[flag]}
              disabled={!editable}
              onChange={(e) => setVehicle(i, (x) => void (x.uses[flag] = e.target.checked))}
              className="h-4 w-4 shrink-0 accent-brand"
            />
          ) : null}
          <NumInput label={`${OVERRIDE_LABEL[key]}, ${v.name}`} value={value} disabled={!editable || (flag !== undefined && !v.uses[flag] && !overridden)} tint={overridden} onChange={(x) => setOverride(i, key, x)} />
          {overridden && editable ? (
            <button type="button" title="Go back to the formula" aria-label={`Reset ${OVERRIDE_LABEL[key]} for ${v.name} to the formula`} onClick={() => setOverride(i, key, null)} className="shrink-0 rounded px-1 text-sm font-bold text-brand hover:bg-brand-tint">
              ↺
            </button>
          ) : null}
        </div>
      </td>
    );
  };
  const calc = (get: (c: (typeof cols)[number]) => React.ReactNode, strong = false) => cols.map((c) => (
    <td key={c.vehicleId} className={COL}>
      <Calc strong={strong}>{get(c)}</Calc>
    </td>
  ));

  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={LABEL}>Vehicle option</th>
              {sheet.vehicles.map((v, i) => (
                <th key={v.id} className={`${COL} text-left`}>
                  <TextInput label={`Name of option ${i + 1}`} value={v.name} disabled={!editable} onChange={(x) => setVehicle(i, (y) => void (y.name = x))} className="font-bold" />
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-ink-2">
                      <input type="radio" name="priced-option" aria-label={`Price the quotation on ${v.name}`} checked={sheet.selectedVehicleId === v.id} disabled={!editable} onChange={() => update((s) => void (s.selectedVehicleId = v.id))} className="accent-brand" />
                      Price on this
                    </label>
                    {editable ? (
                      <button
                        type="button"
                        aria-label={`Remove ${v.name}`}
                        onClick={() =>
                          update((s) => {
                            s.vehicles.splice(i, 1);
                            if (s.selectedVehicleId === v.id) s.selectedVehicleId = s.vehicles[0]?.id ?? null;
                          })
                        }
                        className="rounded px-1.5 text-xs font-semibold text-muted hover:bg-brand-tint hover:text-brand-ink"
                      >
                        Remove
                      </button>
                    ) : null}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <Row label="Rate per km" hint="LKR">
              {sheet.vehicles.map((v, i) => (
                <td key={v.id} className={COL}>
                  <NumInput label={`Rate per km, ${v.name}`} value={v.perKm} disabled={!editable} onChange={(x) => setVehicle(i, (y) => void (y.perKm = x))} />
                </td>
              ))}
            </Row>
            <Row label="Guests sharing" hint="blank = all paying guests">
              {sheet.vehicles.map((v, i) => (
                <td key={v.id} className={COL}>
                  <NumInput label={`Guests sharing ${v.name}`} value={v.pax} placeholder={`all ${persons}`} disabled={!editable} onChange={(x) => setVehicle(i, (y) => void (y.pax = Math.round(x)))} />
                  {v.capacity ? <span className="mt-0.5 block text-right text-[11px] text-muted">seats {v.capacity}</span> : null}
                </td>
              ))}
            </Row>
            <Row label="Vehicles" hint="blank = what the seats need">
              {sheet.vehicles.map((v, i) => (
                <td key={v.id} className={COL}>
                  <NumInput label={`Number of ${v.name}`} value={v.count} placeholder={`auto: ${cols[i]?.count ?? 1}`} disabled={!editable} onChange={(x) => setVehicle(i, (y) => void (y.count = Math.round(x)))} />
                </td>
              ))}
            </Row>
            <Row label="Kilometres" hint={`${km2(result.totalKm)} km × rate`}>{cols.map((c, i) => cell(i, "kmCost", c.kmCost))}</Row>
            <Row label="Day rate" hint="tick where it applies">{cols.map((c, i) => cell(i, "dayRate", c.dayRate, "dayRate"))}</Row>
            <Row label="Chauffeur guide" hint="per day, tick where it applies">{cols.map((c, i) => cell(i, "guide", c.guide, "guide"))}</Row>
            <Row label="Guide days" hint="blank = trip days">
              {sheet.vehicles.map((v, i) => (
                <td key={v.id} className={COL}>
                  <NumInput label={`Guide days, ${v.name}`} value={v.guideDays ?? 0} placeholder="trip days" disabled={!editable || !v.uses.guide} onChange={(x) => setVehicle(i, (y) => void (y.guideDays = x > 0 ? Math.round(x) : null))} />
                </td>
              ))}
            </Row>
            <Row label="Driver bata" hint="per day">{cols.map((c, i) => cell(i, "driver", c.driver, "driver"))}</Row>
            <Row label="Assistant bata" hint="per day">{cols.map((c, i) => cell(i, "assistant", c.assistant, "assistant"))}</Row>
            <Row label="Miscellaneous" hint="LKR per vehicle">
              {sheet.vehicles.map((v, i) => (
                <td key={v.id} className={COL}>
                  <NumInput label={`Miscellaneous, ${v.name}`} value={v.miscLkr} disabled={!editable} onChange={(x) => setVehicle(i, (y) => void (y.miscLkr = x))} />
                </td>
              ))}
            </Row>
            <Row label="Other transport ×" hint="times the standing amount">
              {sheet.vehicles.map((v, i) => (
                <td key={v.id} className={COL}>
                  <NumInput label={`Other transport factor, ${v.name}`} value={v.otherMultiplier} placeholder="1" disabled={!editable} onChange={(x) => setVehicle(i, (y) => void (y.otherMultiplier = x))} />
                </td>
              ))}
            </Row>
            <Row label="Transport (other)">{cols.map((c, i) => cell(i, "other", c.other))}</Row>
            <Row label="Total per vehicle">{calc((c) => n0(c.perVehicle))}</Row>
            <Row label="Transport cost" hint="× vehicles">{calc((c) => n0(c.transportCost))}</Row>
            <Row label="Guide accommodation" hint="from the day rows, tick where it applies">{cols.map((c, i) => cell(i, "guideAccom", c.guideAccom, "guideAccom"))}</Row>
            <Row label="Jeep / boat hire">{cols.map((c, i) => cell(i, "jeepBoat", c.jeepBoat))}</Row>
            <Row label="Airport highway">{cols.map((c, i) => cell(i, "highway", c.highway))}</Row>
            <Row label="Total cost, LKR" tone="bg-page/60">{calc((c) => n0(c.totalLkr), true)}</Row>
            <Row label="Per person, LKR">{calc((c) => n2(c.ppLkr))}</Row>
            <Row label="Per person, USD">{calc((c) => n2(c.ppUsd))}</Row>
            <Row label="Transport with VAT" hint={`+${sheet.vatTransportPercent}%`}>{calc((c) => n2(c.transportPp))}</Row>
            <Row label="Accommodation" hint="double room, with meals">{calc((c) => n2(c.accommodationPp))}</Row>
            <Row label="Entrance">{calc((c) => n2(c.entrancePp))}</Row>
            <Row label="Others per person">{calc((c) => n2(c.othersPp))}</Row>
            <Row label="Total cost per person" tone="bg-page/60">{calc((c) => n2(c.costPp), true)}</Row>
            <Row label="Markup, fixed">{calc((c) => n2(c.markupFixed))}</Row>
            <Row label="Markup, %" hint={`${sheet.markupPercent}%`}>{calc((c) => n2(c.markupPercentAmount))}</Row>
            <Row label="Markup with VAT" hint={`+${sheet.vatMarkupPercent}%`}>{calc((c) => n2(c.markupWithVat))}</Row>
            <Row label="Selling price per person" hint="twin share" tone="bg-brand-tint">
              {cols.map((c) => (
                <td key={c.vehicleId} className={COL}>
                  <Calc strong tone={c.vehicleId === sheet.selectedVehicleId ? "bg-brand text-white" : "bg-brand-tint text-brand-ink"} className="text-base">
                    {n2(c.sellPp)}
                  </Calc>
                </td>
              ))}
            </Row>
            <Row label="Single room supplement">{calc((c) => n2(c.singleSupplement))}</Row>
            <Row label="Total single">{calc((c) => n2(c.totalSingle), true)}</Row>
            <Row label="Triple room reduction">{calc((c) => n2(c.tripleReduction))}</Row>
            <Row label="Total triple">{calc((c) => n2(c.totalTriple), true)}</Row>
            <Row label="With tour leader" hint="leader's room and entrance shared">{calc((c) => n2(c.withLeader), true)}</Row>
            {childCount > 0 ? (
              <>
                <Row label="Child: accommodation" hint="the child's room and share of meals">{calc((c) => n2(c.childAccommodationPp))}</Row>
                <Row label="Child: entrance" hint="share of the entrance fees">{calc((c) => n2(c.childEntrancePp))}</Row>
                <Row label="Child: total cost per person" tone="bg-page/60">{calc((c) => n2(c.childCostPp), true)}</Row>
                <Row label="Child: selling price" hint={`${childCount} child${childCount === 1 ? "" : "ren"}`} tone="bg-brand-tint">{calc((c) => n2(c.childSellPp), true)}</Row>
              </>
            ) : null}
            <Row label="Check">
              {cols.map((c) => (
                <td key={c.vehicleId} className={`${COL} text-xs text-brand-ink`}>
                  {c.warnings.map((w) => (
                    <span key={w} className="block">
                      {w}
                    </span>
                  ))}
                </td>
              ))}
            </Row>
          </tbody>
        </table>
      </div>

      {editable ? (
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Vehicle type to add" value={adding} onChange={(e) => setAdding(e.target.value)} className={SELECT}>
            <option value="">Add a vehicle option from the fleet…</option>
            {lookups.fleet.map((f) => (
              <option key={f.vehicleTypeId} value={f.vehicleTypeId}>
                {f.name} (seats {f.maxCapacity})
              </option>
            ))}
          </select>
          <Button variant="secondary" disabled={!adding || busy} onClick={addVehicle} className="h-9 px-3">
            {busy ? "Adding…" : "Add"}
          </Button>
          <span className="text-xs text-muted">Its rate per km comes from master data; you can type over any figure.</span>
          {message ? <span role="alert" className="text-sm font-semibold text-brand-ink">{message}</span> : null}
        </div>
      ) : null}
    </div>
  );
}

export { SectionTitle };
