"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { quickViewAction, type QuickView as QuickViewData } from "../quick-view-action";
import { ItineraryView, shortDate } from "./itinerary-view";

type Loaded = { status: "idle" } | { status: "loading" } | { status: "failed"; message: string } | { status: "ready"; view: QuickViewData };

const ICON = { width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

/**
 * A "Quick view" button for a row of the quotations list: it opens the itinerary and the hotels in a panel beside the list, so the Manager need not open the
 * whole quotation. The itinerary is fetched when the button is pressed (and kept for the next press); the server decides who may see it and sends no prices.
 */
export function QuickView({ id, reference }: { id: number; reference: string }) {
  const [loaded, setLoaded] = useState<Loaded>({ status: "idle" });
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  async function press() {
    setOpen(true);
    if (loaded.status === "ready" || loaded.status === "loading") return;
    setLoaded({ status: "loading" });
    try {
      const result = await quickViewAction(id);
      setLoaded(result.ok ? { status: "ready", view: result.view } : { status: "failed", message: result.message });
    } catch {
      setLoaded({ status: "failed", message: "The itinerary could not be loaded. Try again." });
    }
  }

  const view = loaded.status === "ready" ? loaded.view : null;

  return (
    <>
      <button
        type="button"
        onClick={press}
        aria-label={`Quick view of ${reference}`}
        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line-input bg-surface px-2.5 text-xs font-semibold text-ink-2 transition-colors hover:bg-brand-tint hover:text-brand-ink"
      >
        <svg {...ICON} width={15} height={15}>
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        Quick view
      </button>
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setOpen(false);
        }}
        aria-label={`Itinerary of ${reference}`}
        className="m-0 ml-auto h-dvh max-h-none w-[min(100vw,44rem)] max-w-none overflow-hidden border-l border-line bg-page p-0 text-ink shadow-2xl backdrop:bg-black/40"
      >
        {open ? (
          <div className="flex h-full flex-col">
            <header className="flex items-start justify-between gap-4 border-b border-divider bg-surface px-5 py-3.5">
              <div className="min-w-0">
                <h2 className="truncate text-base font-bold">{reference}{view?.clientName ? <span className="font-normal text-ink-2"> · {view.clientName}</span> : null}</h2>
                {view ? (
                  <p className="text-xs text-muted">
                    {view.statusLabel}
                    {view.startDate && view.endDate ? ` · ${shortDate(view.startDate)} to ${shortDate(view.endDate)}` : ""} · {view.guests}
                  </p>
                ) : null}
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <Link href={`/quotations/${id}`} className="text-sm font-semibold text-link hover:text-link-hover">
                  Open full quotation
                </Link>
                <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded-md p-1.5 text-ink-2 hover:bg-brand-tint hover:text-brand-ink">
                  <svg {...ICON} width={18} height={18}>
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </div>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              {loaded.status === "loading" ? <p className="text-sm text-muted">Loading the itinerary…</p> : null}
              {loaded.status === "failed" ? <p className="text-sm font-semibold text-brand-ink">{loaded.message}</p> : null}
              {view ? (
                view.days.length ? (
                  <div className="flex flex-col gap-5">
                    {view.stays.length ? (
                      <section>
                        <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Hotels</h3>
                        <ul className="flex flex-col gap-1 rounded-lg border border-line bg-surface p-3 text-sm">
                          {view.stays.map((s, i) => (
                            <li key={i}>
                              <span className="font-semibold">{s.property}</span>
                              <span className="text-muted"> · {s.destination} · {shortDate(s.checkIn)} to {shortDate(s.checkOut)}, {s.nights} night{s.nights === 1 ? "" : "s"}</span>
                            </li>
                          ))}
                        </ul>
                      </section>
                    ) : null}
                    <section>
                      <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Itinerary</h3>
                      <ItineraryView days={view.days} details={view.details} />
                    </section>
                  </div>
                ) : (
                  <p className="text-sm text-muted">No itinerary yet. It appears once the dates and destinations are set.</p>
                )
              ) : null}
            </div>
          </div>
        ) : null}
      </dialog>
    </>
  );
}
