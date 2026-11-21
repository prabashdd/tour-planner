"use client";

import Link from "next/link";
import { useFormStatus } from "react-dom";
import { buttonClass } from "@/components/ui/button";

/** Every step saves a Draft: "Save draft" stays on the step, "Save and continue" goes on (FR-8.6). */
export function StepButtons({ back, continueLabel = "Save and continue" }: { back?: string; continueLabel?: string }) {
  const { pending } = useFormStatus();
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-divider pt-5">
      <button type="submit" name="intent" value="continue" disabled={pending} className={buttonClass("primary")}>
        {pending ? "Saving…" : continueLabel}
      </button>
      <button type="submit" name="intent" value="save" disabled={pending} className={buttonClass("secondary")}>
        Save draft
      </button>
      {back ? (
        <Link href={back} className="inline-flex h-11 items-center px-3 text-sm font-semibold text-link hover:text-link-hover">
          Back
        </Link>
      ) : null}
    </div>
  );
}
