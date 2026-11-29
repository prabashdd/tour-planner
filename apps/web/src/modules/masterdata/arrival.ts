/** The charges of the arrival day (ADR 0050): the list and Head Office's default price of each, in US dollars. */
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { DomainError, parseUsd, toDecimalString, type Cents } from "@/modules/shared";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import { check, duplicate, logChange, notFound } from "./manage-common";
import * as t from "./schema";

export type ArrivalCharge = { id: number; name: string; mandatory: boolean; priceCents: Cents | null; sort: number; active: boolean };

const toCharge = (r: typeof t.arrivalCharge.$inferSelect): ArrivalCharge => ({ id: r.id, name: r.name, mandatory: r.mandatory, priceCents: r.price === null ? null : parseUsd(r.price), sort: r.sort, active: r.active });

/** Every charge, switched off ones included (Head Office's page, and the names on an old quotation). */
export async function listArrivalCharges(db: DbOrTx = getDb()): Promise<ArrivalCharge[]> {
  return (await db.select().from(t.arrivalCharge).orderBy(asc(t.arrivalCharge.sort), asc(t.arrivalCharge.id))).map(toCharge);
}

const schema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(80, "At most 80 characters"),
  mandatory: z.boolean(),
  /** Blank: no price set yet. */
  price: z.string().trim(),
  sort: z.number().int().min(0).max(999),
  active: z.boolean(),
});
export type ArrivalChargeInput = z.input<typeof schema>;

export async function saveArrivalCharge(actor: string, id: number | null, input: ArrivalChargeInput): Promise<{ id: number }> {
  const v = check(schema, input);
  let price: string | null = null;
  if (v.price !== "") {
    try {
      const c = parseUsd(v.price);
      if (c < 0) throw new Error();
      price = toDecimalString(c);
    } catch {
      const message = "Enter the price in US dollars, for example 25 or 25.50, or leave it blank.";
      throw new DomainError("invalid", message, { price: message });
    }
  }
  return getDb().transaction(async (tx) => {
    try {
      if (id === null) {
        const [row] = await tx.insert(t.arrivalCharge).values({ name: v.name, mandatory: v.mandatory, price, sort: v.sort, active: v.active }).returning({ id: t.arrivalCharge.id });
        await logChange(tx, actor, "arrival_charge", "created", row!.id, { name: v.name, mandatory: v.mandatory, price });
        return { id: row!.id };
      }
      const res = await tx.update(t.arrivalCharge).set({ name: v.name, mandatory: v.mandatory, price, sort: v.sort, active: v.active }).where(eq(t.arrivalCharge.id, id)).returning({ id: t.arrivalCharge.id });
      if (!res.length) throw notFound("charge");
      await logChange(tx, actor, "arrival_charge", "updated", id, { name: v.name, mandatory: v.mandatory, price, active: v.active });
      return { id };
    } catch (error) {
      return duplicate(error, "name", "A charge with this name already exists.");
    }
  });
}
