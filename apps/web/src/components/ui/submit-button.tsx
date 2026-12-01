"use client";

import { useFormStatus } from "react-dom";
import { buttonClass } from "./button";

/** A submit button that disables itself and says what it is doing while the form is being sent. */
export function SubmitButton({
  children,
  pendingLabel = "Please wait…",
  variant = "primary",
  className = "",
  disabled = false,
}: {
  children: React.ReactNode;
  pendingLabel?: string;
  variant?: "primary" | "secondary" | "ghost";
  className?: string;
  /** The button is shown but cannot be used yet (the reason goes beside it). */
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  const off = pending || disabled;
  return (
    <button type="submit" disabled={off} aria-disabled={off} className={buttonClass(variant, className)}>
      {pending ? pendingLabel : children}
    </button>
  );
}
