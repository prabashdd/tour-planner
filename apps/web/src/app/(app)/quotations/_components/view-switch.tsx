import Link from "next/link";

/** Managers and Head Office switch between the step-by-step view and the costing sheet of the same quotation (ADR 0007). */
export function ViewSwitch({ id, current }: { id: number; current: "steps" | "sheet" }) {
  const base = "inline-flex h-11 items-center px-4 text-sm font-semibold transition-colors";
  const on = "bg-brand text-white";
  const off = "bg-surface text-ink hover:bg-brand-tint hover:text-brand-ink";
  return (
    <nav aria-label="Quotation view" className="inline-flex overflow-hidden rounded-md border border-line-input">
      <Link href={`/quotations/${id}`} aria-current={current === "steps" ? "page" : undefined} className={`${base} ${current === "steps" ? on : off}`}>
        Step by step
      </Link>
      <Link href={`/quotations/${id}/sheet`} aria-current={current === "sheet" ? "page" : undefined} className={`${base} border-l border-line-input ${current === "sheet" ? on : off}`}>
        Costing sheet
      </Link>
    </nav>
  );
}
