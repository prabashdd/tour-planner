"use client";

import { useEffect, useRef, useState } from "react";
import { idleStatus, secondsLeft } from "@/lib/idle";

const WARN_MS = 60_000; // told a minute before
const PING_EVERY_MS = 4 * 60_000; // while the person is busy, tell the server now and then
const STORAGE_KEY = "serene:last-activity"; // shared by the tabs of one browser: using one keeps the others signed in
const EVENTS = ["pointerdown", "pointermove", "keydown", "wheel", "scroll", "touchstart"] as const;

function readStored(): number {
  try {
    return Number(window.localStorage.getItem(STORAGE_KEY)) || 0;
  } catch {
    return 0;
  }
}

/**
 * Signs the person out after Head Office's idle time with no use (ADR 0060). Any movement, key or scroll counts as use, in any tab. A minute before the
 * limit a notice offers "Stay signed in" (moving the mouse does the same). While the person is busy the page tells the server now and then, so typing in a
 * long form never lets the session expire under them. The server enforces the same limit by itself, so a closed or sleeping browser is signed out too.
 */
export function IdleSignOut({ idleMinutes, signOut }: { idleMinutes: number; signOut: (formData: FormData) => void | Promise<void> }) {
  const limitMs = idleMinutes * 60_000;
  const last = useRef(0);
  const lastPing = useRef(0);
  const formRef = useRef<HTMLFormElement>(null);
  const [left, setLeft] = useState<number | null>(null);
  const nextRef = useRef<HTMLInputElement>(null);
  const going = useRef(false);

  useEffect(() => {
    last.current = Date.now(); // the page was just opened by someone
    lastPing.current = last.current;
    /** Signs out and comes back to this page after signing in again. */
    const signOutNow = () => {
      if (going.current) return;
      going.current = true;
      if (nextRef.current) nextRef.current.value = `${window.location.pathname}${window.location.search}`;
      formRef.current?.requestSubmit();
    };
    const ping = () => {
      lastPing.current = Date.now();
      fetch("/api/session", { cache: "no-store", redirect: "manual" })
        .then((r) => {
          if (r.status === 401 || r.type === "opaqueredirect") signOutNow(); // the server already ended it
        })
        .catch(() => undefined); // offline: try again at the next beat
    };
    const touch = () => {
      const now = Date.now();
      if (now - last.current < 1000) return; // a mouse sends hundreds of moves a second
      last.current = now;
      try {
        window.localStorage.setItem(STORAGE_KEY, String(now));
      } catch {
        /* storage blocked: this tab alone is counted */
      }
      setLeft(null);
      if (now - lastPing.current >= PING_EVERY_MS) ping();
    };
    const check = () => {
      const idle = Date.now() - Math.max(last.current, readStored());
      const status = idleStatus(idle, limitMs, WARN_MS);
      if (status === "out") signOutNow();
      else if (status === "warn") setLeft(secondsLeft(idle, limitMs));
      else setLeft(null);
    };
    for (const e of EVENTS) window.addEventListener(e, touch, { passive: true, capture: true });
    document.addEventListener("visibilitychange", check);
    const timer = window.setInterval(check, 1000);
    return () => {
      for (const e of EVENTS) window.removeEventListener(e, touch, { capture: true });
      document.removeEventListener("visibilitychange", check);
      window.clearInterval(timer);
    };
  }, [limitMs]);

  return (
    <>
      <form ref={formRef} action={signOut} className="hidden">
        <input type="hidden" name="reason" value="idle" />
        <input ref={nextRef} type="hidden" name="next" defaultValue="/" />
      </form>
      {left !== null ? (
        <div role="alert" className="fixed bottom-4 right-4 z-50 w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-5 text-ink shadow-xl">
          <p className="text-sm font-bold">Still there?</p>
          <p className="mt-1 text-sm text-muted">
            You have not used the system for a while. You will be signed out in <strong className="tabular-nums">{left}</strong> second{left === 1 ? "" : "s"}.
          </p>
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => {
                last.current = Date.now();
                try {
                  window.localStorage.setItem(STORAGE_KEY, String(last.current));
                } catch {
                  /* see above */
                }
                setLeft(null);
                fetch("/api/session", { cache: "no-store" }).catch(() => undefined);
                lastPing.current = Date.now();
              }}
              className="inline-flex h-11 items-center rounded-md bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-700"
            >
              Stay signed in
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
