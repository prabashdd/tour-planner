"use client";

import { useEffect, useState } from "react";
import { SPLASH_COOKIE } from "./designs";

/**
 * The frame of the welcome screen (ADR 0039): it covers the page, fades away by itself after a few seconds (a CSS animation, so it also goes if scripts
 * do not run), and a click, a key or the Skip button ends it at once. Showing it once is remembered with a session cookie.
 */
export function SplashShell({ children }: { children: React.ReactNode }) {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    try {
      document.cookie = `${SPLASH_COOKIE}=1; path=/; SameSite=Lax`;
    } catch {
      // cookies blocked: the splash shows each visit, which is harmless
    }
    const onKey = () => setGone(true);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  if (gone) return null;
  return (
    <div role="presentation" onClick={() => setGone(true)} className="splash fixed inset-0 z-[100] cursor-pointer overflow-hidden bg-[#0b1a12] text-white">
      {children}
      <button
        type="button"
        onClick={() => setGone(true)}
        className="absolute right-4 top-4 z-10 inline-flex h-11 items-center rounded-full bg-black/45 px-5 text-sm font-semibold text-white backdrop-blur-sm hover:bg-black/60 sm:right-8 sm:top-6"
      >
        Skip
      </button>
    </div>
  );
}
