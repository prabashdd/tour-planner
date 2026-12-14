"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { FieldShell } from "./field";

export type SearchOption = { value: string; label: string };

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Every word typed must appear in the label (any order, accents and case ignored), so "holi ap" finds "A Plus Holidays". */
export function matchOptions<T extends SearchOption>(options: readonly T[], query: string): T[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [...options];
  return options.filter((o) => {
    const label = fold(o.label);
    return words.every((w) => label.includes(w));
  });
}

/**
 * A dropdown you can type into to narrow a long list (a combobox: arrow keys move, Enter picks, Escape closes). It submits like a select: the chosen value goes
 * in the hidden field `name`. `pinned` options stay at the top whatever is typed (for "my company is not listed"). Typing again after a choice clears it, so
 * a half-typed name is never submitted as if it were a choice.
 */
export function SearchSelect({
  label,
  name,
  id = name,
  options,
  pinned = [],
  value,
  onChange,
  required,
  error,
  hint,
  placeholder = "Type to search…",
  emptyText = "Nothing matches.",
}: {
  label: string;
  name: string;
  id?: string;
  options: readonly SearchOption[];
  pinned?: readonly SearchOption[];
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  error?: string;
  hint?: string;
  placeholder?: string;
  emptyText?: string;
}) {
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const all = useMemo(() => [...pinned, ...options], [pinned, options]);
  const chosen = all.find((o) => o.value === value);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(chosen?.label ?? "");
  const [active, setActive] = useState(0);

  const shown = useMemo(() => [...pinned, ...matchOptions(options, chosen && query === chosen.label ? "" : query)], [pinned, options, query, chosen]);
  const found = shown.length - pinned.length;

  // the field is "required" for the browser too: no choice, no submit
  useEffect(() => {
    input.current?.setCustomValidity(required && !value ? "Choose from the list." : "");
  }, [required, value]);

  // keep the highlighted row in view while the arrow keys move
  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const pick = (o: SearchOption) => {
    onChange(o.value);
    setQuery(o.label);
    setOpen(false);
  };

  const close = () => {
    setOpen(false);
    setQuery(chosen?.label ?? ""); // a half-typed name is dropped
  };

  return (
    <FieldShell id={id} label={label} error={error} hint={hint} required={required}>
      <div
        className="relative"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) close();
        }}
      >
        <input type="hidden" name={name} value={value} />
        <input
          ref={input}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && shown[active] ? `${listId}-${active}` : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
          autoComplete="off"
          required={required}
          placeholder={placeholder}
          value={query}
          onFocus={(event) => {
            setOpen(true);
            if (chosen) event.currentTarget.select(); // typing replaces the choice
          }}
          onClick={() => setOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(pinned.length); // the first real match, not the pinned row
            setOpen(true);
            if (value) onChange("");
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setOpen(true);
              setActive((a) => Math.min(a + 1, shown.length - 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (event.key === "Enter" && open) {
              event.preventDefault(); // Enter picks; it must not submit the form
              if (shown[active]) pick(shown[active]);
            } else if (event.key === "Escape" && open) {
              event.preventDefault();
              close();
            }
          }}
          className={`h-11 w-full rounded-md border bg-surface px-3.5 pr-9 text-sm text-ink placeholder:text-placeholder focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25 ${error ? "border-brand" : "border-line-input"}`}
        />
        <span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted">
          ▾
        </span>
        {open ? (
          <ul ref={list} id={listId} role="listbox" aria-label={label} className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-md border border-line bg-surface py-1 text-sm shadow-lg">
            {shown.map((o, i) => (
              <li
                key={o.value}
                id={`${listId}-${i}`}
                data-index={i}
                role="option"
                aria-selected={o.value === value}
                onMouseDown={(event) => event.preventDefault()} // keep focus in the input so the list does not close before the click lands
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(o)}
                className={`cursor-pointer px-3.5 py-2 ${i === active ? "bg-brand-tint" : ""} ${o.value === value ? "font-semibold text-brand-ink" : "text-ink"} ${i === pinned.length - 1 ? "border-b border-divider" : ""}`}
              >
                {o.label}
              </li>
            ))}
            {found === 0 ? <li className="px-3.5 py-2 text-muted">{emptyText}</li> : null}
          </ul>
        ) : null}
      </div>
    </FieldShell>
  );
}
