"use client";

import { useEffect, useRef, useState } from "react";
import { TextField } from "./field";

/**
 * A text field that asks the server about what is typed, a moment after typing stops, and shows the answer as a warning under the
 * field (not an error: the form can still be saved). `check` is a server action that returns the warning, or null for none.
 */
export function CheckedTextField({
  check,
  label,
  name,
  defaultValue,
  error,
  hint,
  required,
}: {
  check: (value: string) => Promise<string | null>;
  label: string;
  name: string;
  defaultValue?: string;
  error?: string;
  hint?: string;
  required?: boolean;
}) {
  const [warning, setWarning] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(0);

  function ask(value: string) {
    if (timer.current) clearTimeout(timer.current);
    const turn = ++latest.current;
    timer.current = setTimeout(async () => {
      try {
        const answer = await check(value);
        if (turn === latest.current) setWarning(answer);
      } catch {
        if (turn === latest.current) setWarning(null);
      }
    }, 350);
  }

  // The name that was already typed (an error came back, or this is an edit): look at it once.
  useEffect(() => {
    if (defaultValue) ask(defaultValue);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on first show
  }, []);

  return (
    <div className="flex flex-col gap-1.5">
      <TextField label={label} name={name} defaultValue={defaultValue} error={error} hint={hint} required={required} onChange={(e) => ask(e.currentTarget.value)} autoComplete="off" />
      {warning ? (
        <p role="status" className="rounded-md border border-status-review-fg/30 bg-status-review-bg px-3 py-2 text-xs font-semibold text-status-review-fg">
          {warning}
        </p>
      ) : null}
    </div>
  );
}
