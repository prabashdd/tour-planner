"use client";

import { useState } from "react";
import { liveDistanceAction } from "./live-distance-actions";

type State = { status: "idle" } | { status: "busy" } | { status: "found"; km: number; minutes: number | null } | { status: "failed"; message: string };

export const hoursAndMinutes = (minutes: number | null): string => {
  if (minutes === null) return "";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
};

/**
 * Asks Google for the road distance between two places and offers it as a suggestion. "Use" puts the figure in the distance
 * field named by `fieldName` (the planner can still change it); nothing is saved by this button.
 */
export function LiveDistanceFinder({ fromId, toId, fieldName }: { fromId: number; toId: number; fieldName: string }) {
  const [state, setState] = useState<State>({ status: "idle" });

  async function find() {
    setState({ status: "busy" });
    try {
      const r = await liveDistanceAction(fromId, toId);
      setState(r.ok ? { status: "found", km: r.km, minutes: r.minutes } : { status: "failed", message: r.message });
    } catch {
      setState({ status: "failed", message: "Could not ask Google just now. Type the distance instead." });
    }
  }

  function use(km: number) {
    const input = document.getElementsByName(fieldName)[0] as HTMLInputElement | undefined;
    if (!input) return;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    set?.call(input, String(km));
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.focus();
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
      <button
        type="button"
        onClick={find}
        disabled={state.status === "busy"}
        className="inline-flex h-8 items-center rounded-md border border-line-input bg-surface px-2.5 font-semibold text-ink-2 transition-colors hover:bg-brand-tint hover:text-brand-ink disabled:opacity-60"
      >
        {state.status === "busy" ? "Asking Google…" : "Find live"}
      </button>
      {state.status === "found" ? (
        <>
          <span className="font-semibold text-ink">
            {state.km} km{state.minutes !== null ? `, about ${hoursAndMinutes(state.minutes)}` : ""} <span className="font-normal text-muted">on Google</span>
          </span>
          <button type="button" onClick={() => use(state.km)} className="rounded-md px-2 py-1 font-semibold text-link hover:underline">
            Use {state.km} km
          </button>
        </>
      ) : null}
      {state.status === "failed" ? (
        <span role="alert" className="text-brand-ink">
          {state.message}
        </span>
      ) : null}
    </div>
  );
}
