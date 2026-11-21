/**
 * From cost lines to the bill (FR-9.3, FR-9.4): markup, the guest entry-fee tax, the promotion and the total.
 * Pure. Every line is rounded to a whole cent on its own (shared/money), and the bill is the sum of those lines.
 *
 * How the Agent's markup is applied (ADR 0006): it is built into each line, so the client sees prices rather than a
 * margin, and the lines add up exactly to the subtotal. The guest entry tax is then 18% of the taxable lines as billed, so
 * the tax line is exactly what it says. The promotion comes off the subtotal (before tax); only one promotion applies.
 */
import { addPercent, percentOf, sum, type Cents } from "@/modules/shared";
import type { AppliedDiscount, CostLine, PricedLine, Totals } from "./types";

export type PromotionInput = {
  id: number;
  name: string;
  type: "PERCENTAGE" | "FIXED_AMOUNT" | "COMPLIMENTARY";
  /** Percent (for PERCENTAGE) */
  percent?: number;
  /** US cents (for FIXED_AMOUNT) */
  amountCents?: Cents;
  description?: string | null;
};

export function computeTotals(input: { lines: readonly CostLine[]; markupPercent: number; taxPercent: number; promotion?: PromotionInput | null }): Totals {
  const { markupPercent, taxPercent } = input;
  const lines: PricedLine[] = input.lines.map((l) => ({ ...l, sellCents: addPercent(l.costCents, markupPercent) }));
  const costCents = sum(...lines.map((l) => l.costCents));
  const subtotalCents = sum(...lines.map((l) => l.sellCents));
  const taxableCents = sum(...lines.filter((l) => l.taxable).map((l) => l.sellCents));
  const taxCents = percentOf(taxableCents, taxPercent);

  const discounts: AppliedDiscount[] = [];
  const p = input.promotion;
  if (p) {
    let cents = 0;
    if (p.type === "PERCENTAGE") cents = percentOf(subtotalCents, p.percent ?? 0);
    else if (p.type === "FIXED_AMOUNT") cents = Math.min(p.amountCents ?? 0, subtotalCents);
    discounts.push({ promotionId: p.id, name: p.name, type: p.type, cents: Math.max(0, Math.min(cents, subtotalCents)), description: p.description ?? null });
  }
  const discountCents = sum(...discounts.map((d) => d.cents));

  return {
    currency: "USD",
    lines,
    costCents,
    markupPercent,
    markupCents: subtotalCents - costCents,
    subtotalCents,
    taxPercent,
    taxCents,
    discounts,
    discountCents,
    totalCents: subtotalCents + taxCents - discountCents,
  };
}
