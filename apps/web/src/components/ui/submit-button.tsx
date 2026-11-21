"use client";

import { useFormStatus } from "react-dom";
import { buttonClass } from "./button";

/** A submit button that disables itself and says what it is doing while the form is being sent. */
export function SubmitButton({
  children,
  pendingLabel = "Please wait…",
  variant = "primary",
  className = "",
}: {
  children: React.ReactNode;
  pendingLabel?: string;
  variant?: "primary" | "secondary" | "ghost";
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-disabled={pending} className={buttonClass(variant, className)}>
      {pending ? pendingLabel : children}
    </button>
  );
}
