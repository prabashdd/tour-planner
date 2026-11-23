"use client";

import { useState } from "react";

/** Copies a block of text to the clipboard and says so. If the browser refuses, the text is shown to select and copy by hand. */
export function CopyButton({ text, label = "Copy", className }: { text: string; label?: string; className?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
      setTimeout(() => setState("idle"), 2500);
    } catch {
      setState("manual");
    }
  }
  return (
    <span className="inline-flex flex-col gap-2">
      <button
        type="button"
        onClick={copy}
        className={className ?? "inline-flex h-10 items-center rounded-md border border-line-input bg-surface px-4 text-sm font-semibold hover:bg-brand-tint hover:text-brand-ink"}
      >
        {state === "copied" ? "Copied" : label}
      </button>
      {state === "manual" ? <textarea readOnly value={text} rows={8} onFocus={(e) => e.currentTarget.select()} className="w-full min-w-72 rounded-md border border-line-input bg-surface p-2 text-xs" aria-label="Text to copy" /> : null}
    </span>
  );
}
