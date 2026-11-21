"use client";

import { useEffect, useRef, useState } from "react";

/** Two decimals with thousands separators, as the Excel sheet shows its figures. */
export const n2 = (x: number): string => (Number.isFinite(x) ? x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "0.00");
/** Kilometres: at most two decimal places, no trailing zeros. */
export const km2 = (x: number): string => String(Math.round(x * 100) / 100);
export const n0 = (x: number): string => (Number.isFinite(x) ? Math.round(x).toLocaleString("en-US") : "0");

const CELL = "h-9 w-full min-w-0 rounded-md border border-line-input bg-surface px-2 text-right text-sm tabular-nums text-ink placeholder:text-muted/60 focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand disabled:border-transparent disabled:bg-transparent";

/**
 * A number the Manager types, like an Excel cell. It keeps its own text while typing ("12." stays "12.") and follows the sheet
 * when another control (a picker, a reset) changes the value. A blank is 0.
 */
export function NumInput({
  value,
  onChange,
  disabled,
  label,
  min = 0,
  max,
  className = "",
  tint = false,
  placeholder = "0",
  title,
}: {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  label: string;
  min?: number;
  max?: number;
  className?: string;
  /** Shown tinted: a typed-over formula cell. */
  tint?: boolean;
  placeholder?: string;
  title?: string;
}) {
  const show = (v: number) => (v === 0 ? "" : String(Math.round(v * 1e6) / 1e6));
  const [text, setText] = useState(show(value));
  const last = useRef(value);
  useEffect(() => {
    if (value !== last.current) {
      last.current = value;
      setText(show(value));
    }
  }, [value]);
  return (
    <input
      inputMode="decimal"
      aria-label={label}
      title={title}
      value={text}
      placeholder={placeholder}
      disabled={disabled}
      onChange={(e) => {
        const t = e.target.value;
        setText(t);
        const v = t.trim() === "" ? 0 : Number(t);
        if (Number.isFinite(v) && v >= min && (max === undefined || v <= max)) {
          last.current = v;
          onChange(v);
        }
      }}
      onBlur={() => setText(show(last.current))}
      className={`${CELL} ${tint ? "bg-brand-tint" : ""} ${className}`}
    />
  );
}

export function TextInput({ value, onChange, disabled, label, className = "", placeholder = "" }: { value: string; onChange: (value: string) => void; disabled?: boolean; label: string; className?: string; placeholder?: string }) {
  return (
    <input
      aria-label={label}
      value={value}
      placeholder={placeholder}
      disabled={disabled}
      maxLength={120}
      onChange={(e) => onChange(e.target.value)}
      className={`h-9 w-full min-w-0 rounded-md border border-line-input bg-surface px-2 text-sm text-ink placeholder:text-muted/60 focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand disabled:border-transparent disabled:bg-transparent ${className}`}
    />
  );
}

export const SELECT = "h-9 min-w-0 rounded-md border border-line-input bg-surface px-2 text-sm text-ink focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand disabled:opacity-60";

/** A calculated cell: read-only, on the page tone. */
export function Calc({ children, strong = false, className = "", tone = "bg-page" }: { children: React.ReactNode; strong?: boolean; className?: string; tone?: string }) {
  return <div className={`flex h-9 items-center justify-end rounded-md px-2 text-sm tabular-nums ${tone} ${strong ? "font-extrabold" : ""} ${className}`}>{children}</div>;
}

export function SectionTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 className="text-lg font-extrabold">{title}</h2>
      {hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  );
}
