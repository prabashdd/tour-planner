/** Shared helpers for the Head Office edit functions: validation into field errors, and one-line audited writes. */
import type { ZodType } from "zod";
import { DomainError, zodFieldErrors } from "@/modules/shared";
import { audit, type Tx } from "@/modules/shared/server";

/** Validate input; a bad field becomes a DomainError whose fieldErrors the form shows next to the field. */
export function check<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new DomainError("invalid", "Please check the highlighted fields.", zodFieldErrors(result.error));
  return result.data;
}

export const notFound = (what: string) => new DomainError("not_found", `That ${what} no longer exists.`);

export const logChange = (tx: Tx, actor: string, entity: string, action: "created" | "updated" | "deleted", id: string | number, detail?: unknown) =>
  audit(tx, { actor, action: `masterdata.${entity}_${action}`, subjectType: entity, subjectId: String(id), detail });

/** A unique-violation from Postgres as a field error ("already exists"). */
export function duplicate(error: unknown, field: string, message: string): never {
  const e = error as { code?: string; cause?: { code?: string } };
  if (e?.code === "23505" || e?.cause?.code === "23505") throw new DomainError("duplicate", message, { [field]: message });
  throw error;
}
