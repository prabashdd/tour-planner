"use client";

import { useRef, useState, useTransition } from "react";
import { ActionForm } from "@/components/action-form";
import type { FormState } from "@/lib/form-state";
import { buttonClass } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { addTransportCostAction, quoteTollAction } from "../actions";

const field =
  "h-11 rounded-md border border-line-input bg-surface px-3 text-sm font-normal";

type Quote = Extract<
  Awaited<ReturnType<typeof quoteTollAction>>,
  { quote: unknown }
>["quote"];

/**
 * The form that adds a driver cost or trip expense (FR-5.4; ADR 0026). When the kind is Tolls, a small expressway calculator opens under it
 * (ADR 0056): the Manager types the entrance and the exit, and the toll for the quotation's vehicle is read from the expressway tolls Head Office
 * holds. "Use this" puts the amount (in dollars) and a note about the journey into the form, where both can still be changed before Add.
 */
export function AddCostForm({
  quotationId,
  kinds,
  interchanges,
  categories,
  defaultCategory,
  vehicle,
}: {
  quotationId: number;
  kinds: { value: string; label: string }[];
  interchanges: string[];
  categories: { category: number; name: string }[];
  defaultCategory: number;
  vehicle: string | null;
}) {
  const [kind, setKind] = useState(kinds[0]?.value ?? "");
  const noteRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  /** The form empties itself once an expense is added, which puts the Kind back to the first one: the state follows it, and the calculator closes. */
  const add = async (previous: FormState, formData: FormData) => {
    const state = await addTransportCostAction(previous, formData);
    if (state.ok) setKind(kinds[0]?.value ?? "");
    return state;
  };
  return (
    <div className="flex flex-col gap-4">
      <ActionForm action={add}>
        <div className="grid items-end gap-3 sm:grid-cols-[12rem_minmax(0,1fr)_9rem_auto]">
          <input type="hidden" name="quotationId" value={quotationId} />
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
            Kind
            <select
              name="kind"
              value={kind}
              onChange={(e) => setKind(e.target.value)}
              className={field}
            >
              {kinds.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
            Note
            <input
              ref={noteRef}
              name="label"
              maxLength={80}
              placeholder="Optional"
              className={field}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
            Amount (USD)
            <input
              ref={amountRef}
              name="amount"
              inputMode="decimal"
              placeholder="0.00"
              className={field}
            />
          </label>
          <SubmitButton variant="secondary">Add</SubmitButton>
        </div>
      </ActionForm>
      {kind === "TOLLS" ? (
        <TollCalculator
          quotationId={quotationId}
          interchanges={interchanges}
          categories={categories}
          defaultCategory={defaultCategory}
          vehicle={vehicle}
          onUse={(quote) => {
            if (amountRef.current) amountRef.current.value = quote.amountUsd;
            if (noteRef.current)
              noteRef.current.value = quote.note.slice(0, 80);
          }}
        />
      ) : null}
    </div>
  );
}

const MAX_JOURNEYS = 10;
type Journey = { entrance: string; exit: string; back: boolean };

function TollCalculator({
  quotationId,
  interchanges,
  categories,
  defaultCategory,
  vehicle,
  onUse,
}: {
  quotationId: number;
  interchanges: string[];
  categories: { category: number; name: string }[];
  defaultCategory: number;
  vehicle: string | null;
  onUse: (quote: Quote) => void;
}) {
  const [journeys, setJourneys] = useState<Journey[]>([
    { entrance: "", exit: "", back: false },
  ]);
  const [category, setCategory] = useState(defaultCategory);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [used, setUsed] = useState(false);
  const [pending, start] = useTransition();
  const listId = `interchanges-${quotationId}`;

  const changed = () => {
    setQuote(null);
    setUsed(false);
  };
  const change = (index: number, patch: Partial<Journey>) => {
    setJourneys((all) =>
      all.map((j, i) => (i === index ? { ...j, ...patch } : j)),
    );
    changed();
  };
  const find = () => {
    setError(null);
    setUsed(false);
    start(async () => {
      const result = await quoteTollAction({ quotationId, journeys, category });
      if ("error" in result) {
        setQuote(null);
        setError(result.error);
      } else setQuote(result.quote);
    });
  };
  /** Pressing Enter in the calculator looks the toll up; it never submits the form it sits beside. */
  const enter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      find();
    }
  };

  return (
    <div
      className="flex flex-col gap-3 rounded-lg border border-line bg-page p-4"
      role="group"
      aria-label="Expressway toll calculator"
    >
      <div>
        <h3 className="text-sm font-bold text-ink">
          Expressway toll calculator
        </h3>
        <p className="text-xs text-muted">
          Type to search the entrance and the exit of each journey; the tolls
          are added together.{" "}
          {vehicle
            ? `The toll is read for ${vehicle}.`
            : "No vehicle is chosen yet, so choose the category."}
        </p>
      </div>
      <datalist id={listId}>
        {interchanges.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <div className="flex flex-col gap-3">
        {journeys.map((j, i) => (
          <div
            key={i}
            className="flex flex-col gap-2 rounded-md border border-line p-3"
            role="group"
            aria-label={`Journey ${i + 1}`}
          >
            <div className="grid items-end gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
                {journeys.length > 1 ? `Entrance ${i + 1}` : "Entrance"}
                <input
                  value={j.entrance}
                  onChange={(e) => change(i, { entrance: e.target.value })}
                  onKeyDown={enter}
                  list={listId}
                  placeholder="For example Kottawa"
                  autoComplete="off"
                  className={field}
                />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
                {journeys.length > 1 ? `Exit ${i + 1}` : "Exit"}
                <input
                  value={j.exit}
                  onChange={(e) => change(i, { exit: e.target.value })}
                  onKeyDown={enter}
                  list={listId}
                  placeholder="For example Galle"
                  autoComplete="off"
                  className={field}
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-sm text-ink-2">
                <input
                  type="checkbox"
                  checked={j.back}
                  onChange={(e) => change(i, { back: e.target.checked })}
                />
                Also the way back (exit to entrance)
              </label>
              {journeys.length > 1 ? (
                <button
                  type="button"
                  onClick={() => {
                    setJourneys((all) => all.filter((_, k) => k !== i));
                    changed();
                  }}
                  className="text-sm font-semibold text-link hover:text-link-hover"
                >
                  Remove journey {i + 1}
                </button>
              ) : null}
            </div>
          </div>
        ))}
        {journeys.length < MAX_JOURNEYS ? (
          <div>
            <button
              type="button"
              onClick={() => {
                setJourneys((all) => [
                  ...all,
                  {
                    entrance: all[all.length - 1]?.exit ?? "",
                    exit: "",
                    back: false,
                  },
                ]);
                changed();
              }}
              className={buttonClass("secondary")}
            >
              Add another journey
            </button>
          </div>
        ) : null}
      </div>
      <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
          Vehicle category
          <select
            value={category}
            onChange={(e) => {
              setCategory(Number(e.target.value));
              changed();
            }}
            className={field}
          >
            {categories.map((c) => (
              <option key={c.category} value={c.category}>
                {`Category ${String(c.category).padStart(2, "0")}: ${c.name}`}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={find}
          disabled={pending}
          className={buttonClass("secondary")}
        >
          {pending
            ? "Looking up…"
            : journeys.length > 1
              ? "Add up the tolls"
              : "Find the toll"}
        </button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-ink-2">
          {error}
        </p>
      ) : null}
      {quote ? (
        <div
          className="flex flex-col gap-2 rounded-md border border-line bg-surface p-3 text-sm"
          aria-live="polite"
        >
          <ul className="flex flex-col gap-0.5">
            {quote.journeys.map((j, i) => (
              <li
                key={`${i}-${j.entrance}-${j.exit}`}
                className="flex justify-between gap-3"
              >
                <span>
                  {j.entrance} to {j.exit}
                  {j.distanceKm !== null ? (
                    <span className="text-muted"> · {j.distanceKm} km</span>
                  ) : null}
                </span>
                <span className="tabular-nums">
                  Rs{" "}
                  {j.feeLkr.toLocaleString("en-US", {
                    maximumFractionDigits: 2,
                  })}
                </span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-divider pt-2">
            <span>
              <strong className="tabular-nums">
                Rs{" "}
                {quote.totalLkr.toLocaleString("en-US", {
                  maximumFractionDigits: 2,
                })}
              </strong>{" "}
              is <strong className="tabular-nums">US${quote.amountUsd}</strong>
              <span className="text-muted">
                {" "}
                at Rs {quote.usdToLkr} to the dollar
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                onUse(quote);
                setUsed(true);
              }}
              className={buttonClass("primary")}
            >
              Use this
            </button>
          </div>
          {used ? (
            <p className="text-xs text-muted">
              Put in the Amount and the Note above. Change either if you wish,
              then press Add.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
