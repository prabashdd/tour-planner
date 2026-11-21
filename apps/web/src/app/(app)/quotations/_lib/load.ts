import { cache } from "react";
import { notFound } from "next/navigation";
import { requireUser } from "@/modules/identity/server";
import { getQuotation } from "@/modules/quotation/server";
import { isDomainError } from "@/modules/shared";

export function parseId(raw: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) notFound();
  return n;
}

/** The quotation for the signed-in user, read once per request however many components ask. A quotation they may not see is "not found". */
export const loadQuotation = cache(async (id: number) => {
  const actor = await requireUser();
  try {
    return { actor, quotation: await getQuotation(actor, id) };
  } catch (error) {
    if (isDomainError(error) && (error.code === "not_found" || error.code === "forbidden")) notFound();
    throw error;
  }
});

export const one = (v: string | string[] | undefined): string | undefined => (typeof v === "string" && v ? v : undefined);
