"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Photo = { name: string; widthPx: number; heightPx: number; author: string | null };
type Source = "GOOGLE" | "UPLOAD";
type Found = { status: "idle" } | { status: "loading" } | { status: "none" } | { status: "ready"; place: string; source: Source; photos: Photo[] };

const imageUrl = (name: string, width: number) => `/place-photos/image?name=${encodeURIComponent(name)}&w=${width}`;

const ICON = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

/**
 * A "Photos" button for a chosen destination, attraction, vehicle type or vehicle. Google is asked only when the button is pressed (each look costs money), and the gallery opens in a modal
 * when there are photos; with none, the button says so. Nothing is saved. The server decides who may see it (Agents).
 */
export function PlacePhotos({ kind, id, name }: { kind: "destination" | "attraction" | "vehicle_type" | "vehicle"; id: number; name: string }) {
  const [found, setFound] = useState<Found>({ status: "idle" });
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  function press() {
    if (found.status === "ready") return setOpen(true);
    if (found.status !== "idle") return;
    setFound({ status: "loading" });
    controller.current = new AbortController();
    fetch(`/place-photos?kind=${kind}&id=${id}`, { signal: controller.current.signal })
      .then((r) => (r.ok ? r.json() : { photos: [] }))
      .then((d: { place?: string | null; source?: Source | null; photos?: Photo[] }) => {
        if (d.photos?.length) {
          setFound({ status: "ready", place: d.place ?? name, source: d.source ?? "GOOGLE", photos: d.photos });
          setOpen(true);
        } else setFound({ status: "none" });
      })
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === "AbortError")) setFound({ status: "none" });
      });
  }

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open, found.status]);

  return (
    <>
      <button
        type="button"
        onClick={press}
        disabled={found.status === "loading" || found.status === "none"}
        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line-input bg-surface px-2.5 text-xs font-semibold text-ink-2 transition-colors hover:bg-brand-tint hover:text-brand-ink disabled:cursor-default disabled:opacity-60 disabled:hover:bg-surface disabled:hover:text-ink-2 print:hidden"
        aria-label={`See photos of ${name}`}
      >
        <svg {...ICON} width={15} height={15}>
          <path d="M4 8a2 2 0 0 1 2-2h1.5l1-1.5h7L17.5 6H19a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8z" />
          <circle cx="12" cy="12.5" r="3.5" />
        </svg>
        {found.status === "loading" ? "Looking…" : found.status === "none" ? "No photos" : "Photos"}
        {found.status === "ready" ? <span className="text-muted">{found.photos.length}</span> : null}
      </button>
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setOpen(false);
        }}
        aria-label={`Photos of ${name}`}
        className="m-auto w-[min(96vw,60rem)] max-w-none overflow-hidden rounded-xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm"
      >
        {open && found.status === "ready" ? <Gallery name={name} source={found.source} photos={found.photos} onClose={() => setOpen(false)} /> : null}
      </dialog>
    </>
  );
}

function Gallery({ name, source, photos, onClose }: { name: string; source: Source; photos: Photo[]; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState<Record<string, "ok" | "failed">>({});
  const touchStart = useRef<number | null>(null);
  const count = photos.length;
  const photo = photos[index]!;

  const go = useCallback((delta: number) => setIndex((i) => (i + delta + count) % count), [count]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  const state = loaded[photo.name];
  const next = photos[(index + 1) % count]!;

  return (
    <div className="flex max-h-[92vh] flex-col">
      <header className="flex items-start justify-between gap-4 border-b border-divider px-5 py-3.5">
        <div className="min-w-0">
          <h2 className="truncate text-base font-bold">{name}</h2>
          <p className="text-xs text-muted">
            Photo {index + 1} of {count} · {source === "GOOGLE" ? "from Google, for reference only" : "uploaded by Head Office"}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close photos" className="rounded-md p-1.5 text-ink-2 hover:bg-brand-tint hover:text-brand-ink">
          <svg {...ICON}>
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </header>

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center bg-black"
        style={{ aspectRatio: "16 / 10", maxHeight: "62vh" }}
        onTouchStart={(e) => (touchStart.current = e.touches[0]?.clientX ?? null)}
        onTouchEnd={(e) => {
          const from = touchStart.current;
          const to = e.changedTouches[0]?.clientX;
          touchStart.current = null;
          if (from !== null && to !== undefined && Math.abs(to - from) > 40) go(to < from ? 1 : -1);
        }}
      >
        {state !== "ok" && state !== "failed" ? <div className="absolute inset-0 animate-pulse bg-white/10" aria-hidden="true" /> : null}
        {state === "failed" ? <p className="px-6 text-center text-sm text-white/80">This photo could not be loaded.</p> : null}
        {/* eslint-disable-next-line @next/next/no-img-element -- the picture comes from our own route (Google's passed through, never saved, or an upload), so the image optimizer has nothing to cache */}
        <img
          key={photo.name}
          src={imageUrl(photo.name, 1280)}
          alt={`${name}, photo ${index + 1} of ${count}`}
          onLoad={() => setLoaded((l) => ({ ...l, [photo.name]: "ok" }))}
          onError={() => setLoaded((l) => ({ ...l, [photo.name]: "failed" }))}
          className={`h-full w-full object-contain transition-opacity duration-300 ${state === "ok" ? "opacity-100" : "opacity-0"}`}
        />
        {/* the next photo is fetched ahead so that moving on feels instant */}
        {count > 1 ? (
          // eslint-disable-next-line @next/next/no-img-element -- see above
          <img src={imageUrl(next.name, 1280)} alt="" aria-hidden="true" className="hidden" />
        ) : null}
        {count > 1 ? (
          <>
            <button type="button" onClick={() => go(-1)} aria-label="Previous photo" className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-black/55 p-2.5 text-white backdrop-blur transition-colors hover:bg-black/75">
              <svg {...ICON} width={22} height={22}>
                <path d="M15 5l-7 7 7 7" />
              </svg>
            </button>
            <button type="button" onClick={() => go(1)} aria-label="Next photo" className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-black/55 p-2.5 text-white backdrop-blur transition-colors hover:bg-black/75">
              <svg {...ICON} width={22} height={22}>
                <path d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </>
        ) : null}
      </div>

      {count > 1 ? (
        <div className="flex flex-wrap gap-2 px-5 py-3" role="list" aria-label="All photos">
          {photos.map((p, i) => (
            <button
              key={p.name}
              type="button"
              role="listitem"
              onClick={() => setIndex(i)}
              aria-label={`Show photo ${i + 1}`}
              aria-current={i === index}
              className={`h-8 min-w-8 rounded-md border-2 px-2 text-xs font-semibold transition-colors ${i === index ? "border-brand bg-brand-tint text-brand-ink" : "border-line-input text-ink-2 hover:bg-brand-tint"}`}
            >
              {i + 1}
            </button>
          ))}
        </div>
      ) : null}

      <footer className="border-t border-divider px-5 py-2.5 text-xs text-muted">
        {photo.author ? <>Photo by {photo.author}. </> : null}
        {source === "GOOGLE" ? "Pictures are shown from Google Maps and are not saved by this system." : "Pictures kept by Head Office."}
      </footer>
    </div>
  );
}
