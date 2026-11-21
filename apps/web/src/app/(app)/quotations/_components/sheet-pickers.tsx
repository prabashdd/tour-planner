"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { addDaysIso, type DayRow, type EntranceLine, type HotelChoice } from "@/modules/quotation";
import { liveDistanceAction } from "@/components/live-distance-actions";
import { attractionFeeAction, attractionListAction, distanceAction, hotelChoicesAction, hotelRatesAction } from "../sheet-actions";
import { n2, SELECT } from "./sheet-fields";
import type { Lookups } from "./sheet-transport";

const BOX = "flex flex-col gap-3 rounded-lg border border-line bg-surface p-4";
const NOTE = "text-sm font-semibold text-brand-ink";

/** Fill a day row from master data: pick a destination and hotel, and the single, double and triple rates for that night come with it. */
export function HotelPicker({
  row,
  index,
  startDate,
  nationality,
  childAges,
  lookups,
  onUse,
  onClose,
}: {
  row: DayRow;
  index: number;
  startDate: string | null;
  nationality: string | null;
  childAges: number[];
  lookups: Lookups;
  onUse: (fill: Pick<DayRow, "hotel" | "propertyId" | "roomId" | "sgl" | "dbl" | "tpl" | "child" | "source" | "master">) => void;
  onClose: () => void;
}) {
  const date = addDaysIso(startDate ?? new Date().toISOString().slice(0, 10), index);
  const [destinationId, setDestinationId] = useState("");
  const [mealPlan, setMealPlan] = useState(lookups.mealPlans.find((m) => m.code === "BB")?.code ?? lookups.mealPlans[0]?.code ?? "BB");
  const [choices, setChoices] = useState<HotelChoice[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function find() {
    if (!destinationId) return;
    setBusy(true);
    setMessage(null);
    const r = await hotelChoicesAction({ destinationId: Number(destinationId), date, mealPlan, nationality });
    setBusy(false);
    if (!r.ok) return setMessage(r.message);
    setChoices(r.value);
    if (!r.value.length) setMessage("No rated hotel in that destination can take two guests for that night on this meal plan.");
  }

  async function use(c: HotelChoice) {
    setBusy(true);
    setMessage(null);
    const r = await hotelRatesAction({ roomId: c.roomId, date, mealPlan, nationality, childAges });
    setBusy(false);
    if (!r.ok) return setMessage(r.message);
    onUse({ hotel: c.property, propertyId: c.propertyId, roomId: c.roomId, sgl: r.value.sgl, dbl: r.value.dbl, tpl: r.value.tpl, child: Math.round(r.value.child * 100) / 100, master: { sgl: r.value.sgl, dbl: r.value.dbl, tpl: r.value.tpl, child: Math.round(r.value.child * 100) / 100 }, source: `${c.room}, ${mealPlan}, rates for ${date}${r.value.notes.length ? ` (${r.value.notes.join("; ")})` : ""}` });
    if (r.value.notes.length) setMessage(`Filled in. ${r.value.notes.join("; ")}: type those rates yourself if you have them.`);
    else onClose();
  }

  return (
    <div className={BOX}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-extrabold">Hotel rates for row {index + 1}{row.label ? ` (${row.label})` : ""}, the night of {date}</h3>
        <button type="button" onClick={onClose} className="text-sm font-semibold text-link hover:text-link-hover">
          Close
        </button>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
          Destination
          <select value={destinationId} onChange={(e) => setDestinationId(e.target.value)} className={SELECT}>
            <option value="">Choose…</option>
            {lookups.destinations.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
          Meal plan
          <select value={mealPlan} onChange={(e) => setMealPlan(e.target.value)} className={SELECT}>
            {lookups.mealPlans.map((m) => (
              <option key={m.code} value={m.code}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <Button variant="secondary" disabled={!destinationId || busy} onClick={find} className="h-9 px-3">
          {busy ? "Looking…" : "Find hotels"}
        </Button>
      </div>
      {message ? <p role="status" className={NOTE}>{message}</p> : null}
      {choices?.length ? (
        <ul className="grid gap-2 sm:grid-cols-2">
          {choices.map((c) => (
            <li key={`${c.propertyId}-${c.roomId}`} className="flex items-center justify-between gap-3 rounded-md border border-line px-3 py-2 text-sm">
              <span>
                <strong>{c.property}</strong>
                {c.stars ? <span className="text-muted"> {c.stars}★</span> : null}
                <span className="block text-xs text-muted">
                  {c.room}: double room ${n2(c.dblUsd)} a night
                </span>
              </span>
              <Button variant="secondary" disabled={busy} onClick={() => use(c)} className="h-8 shrink-0 px-3">
                Use
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Look up the road distance between two places and put it in a day row. */
export function DistanceHelper({ lookups, rows, onUse }: { lookups: Lookups; rows: number; onUse: (row: number, km: number) => void }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [found, setFound] = useState<{ km: number; minutes: number | null; live?: boolean } | null | undefined>(undefined);
  const [target, setTarget] = useState("1");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function find() {
    if (!from || !to) return;
    setBusy(true);
    setMessage(null);
    const r = await distanceAction(Number(from), Number(to));
    setBusy(false);
    if (!r.ok) return setMessage(r.message);
    setFound(r.value);
  }

  /** Google's road distance, as a suggestion: it goes in a row only if the Manager presses Use. */
  async function findLive() {
    if (!from || !to) return;
    setBusy(true);
    setMessage(null);
    try {
      const r = await liveDistanceAction(Number(from), Number(to));
      if (!r.ok) setMessage(r.message);
      else setFound({ km: r.km, minutes: r.minutes, live: true });
    } catch {
      setMessage("Could not ask Google just now. Type the kilometres yourself.");
    }
    setBusy(false);
  }

  const picker = (label: string, value: string, set: (v: string) => void) => (
    <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
      {label}
      <select value={value} onChange={(e) => { set(e.target.value); setFound(undefined); }} className={SELECT}>
        <option value="">Choose…</option>
        {lookups.destinations.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className={BOX}>
      <h3 className="text-sm font-extrabold">Distance from master data</h3>
      <div className="flex flex-wrap items-end gap-2">
        {picker("From", from, setFrom)}
        {picker("To", to, setTo)}
        <Button variant="secondary" disabled={!from || !to || busy} onClick={find} className="h-9 px-3">
          Find
        </Button>
        {lookups.liveDistances ? (
          <Button variant="secondary" disabled={!from || !to || busy} onClick={findLive} className="h-9 px-3">
            Find live
          </Button>
        ) : null}
        {found ? (
          <>
            <span className="pb-2 text-sm font-semibold">
              {found.km} km{found.minutes ? `, about ${Math.round(found.minutes / 6) / 10} hours` : ""}
              {found.live ? <span className="ml-1 font-normal text-muted">live, from Google</span> : null}
            </span>
            <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
              Put it in row
              <select value={target} onChange={(e) => setTarget(e.target.value)} className={SELECT}>
                {Array.from({ length: rows }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {i + 1}
                  </option>
                ))}
              </select>
            </label>
            <Button variant="secondary" disabled={rows === 0} onClick={() => onUse(Number(target) - 1, found.km)} className="h-9 px-3">
              Use
            </Button>
          </>
        ) : null}
      </div>
      {found === null ? <p className={NOTE}>No distance is recorded between those places. Type the kilometres yourself (and add the distance in master data when you can).</p> : null}
      {message ? <p role="alert" className={NOTE}>{message}</p> : null}
    </div>
  );
}

/** Add an entrance fee from master data, priced for the guests' nationality. */
export function AttractionPicker({ lookups, nationality, date, persons, onAdd }: { lookups: Lookups; nationality: string | null; date: string; persons: number; onAdd: (line: EntranceLine) => void }) {
  const [destinationId, setDestinationId] = useState("");
  const [attractions, setAttractions] = useState<{ id: number; name: string }[]>([]);
  const [attractionId, setAttractionId] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function chooseDestination(id: string) {
    setDestinationId(id);
    setAttractionId("");
    setAttractions([]);
    if (!id) return;
    const r = await attractionListAction(Number(id));
    if (r.ok) setAttractions(r.value);
    else setMessage(r.message);
  }

  async function add() {
    if (!attractionId) return;
    setBusy(true);
    setMessage(null);
    const r = await attractionFeeAction({ attractionId: Number(attractionId), nationality, date, persons });
    setBusy(false);
    if (!r.ok) return setMessage(r.message);
    onAdd(r.value);
    setAttractionId("");
  }

  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
        Add from master data
        <select aria-label="Destination of the attraction" value={destinationId} onChange={(e) => chooseDestination(e.target.value)} className={SELECT}>
          <option value="">Destination…</option>
          {lookups.destinations.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </label>
      <select aria-label="Attraction" value={attractionId} onChange={(e) => setAttractionId(e.target.value)} disabled={!attractions.length} className={SELECT}>
        <option value="">{destinationId && !attractions.length ? "No attractions here" : "Attraction…"}</option>
        {attractions.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
      <Button variant="secondary" disabled={!attractionId || busy} onClick={add} className="h-9 px-3">
        {busy ? "Pricing…" : "Add"}
      </Button>
      {message ? <span role="alert" className={NOTE}>{message}</span> : null}
    </div>
  );
}
