/** The default distances added to every tour with transport (ADR 0051): the drives to and from the airport that are not between destinations. */
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { DomainError } from "@/modules/shared";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import { check, logChange, notFound } from "./manage-common";
import * as t from "./schema";

export type DefaultDistance = { id: number; position: "START" | "END"; fromName: string; toName: string; km: number; sort: number; active: boolean };

const toRow = (r: typeof t.defaultDistance.$inferSelect): DefaultDistance => ({ id: r.id, position: r.position as "START" | "END", fromName: r.fromName, toName: r.toName, km: Number(r.km), sort: r.sort, active: r.active });

/** Every default distance in the order they are driven: the START ones, then the END ones (switched-off ones included). */
export async function listDefaultDistances(db: DbOrTx = getDb()): Promise<DefaultDistance[]> {
  const rows = (await db.select().from(t.defaultDistance).orderBy(asc(t.defaultDistance.sort), asc(t.defaultDistance.id))).map(toRow);
  return [...rows.filter((r) => r.position === "START"), ...rows.filter((r) => r.position === "END")];
}

const schema = z.object({
  position: z.enum(["START", "END"], { error: "Choose where it is driven" }),
  fromName: z.string().trim().min(1, "Enter where it starts").max(60, "At most 60 characters"),
  toName: z.string().trim().min(1, "Enter where it ends").max(60, "At most 60 characters"),
  km: z.string().trim().min(1, "Enter the distance in km"),
  sort: z.number().int().min(0).max(999),
  active: z.boolean(),
});
export type DefaultDistanceInput = z.input<typeof schema>;

export async function saveDefaultDistance(actor: string, id: number | null, input: DefaultDistanceInput): Promise<{ id: number }> {
  const v = check(schema, input);
  const km = Number(v.km.replace(/,/g, ""));
  if (!Number.isFinite(km) || km < 0 || km > 1000) {
    const message = "Enter the distance in km, between 0 and 1,000.";
    throw new DomainError("invalid", message, { km: message });
  }
  const value = (Math.round(km * 10) / 10).toFixed(1);
  return getDb().transaction(async (tx) => {
    const values = { position: v.position, fromName: v.fromName, toName: v.toName, km: value, sort: v.sort, active: v.active };
    if (id === null) {
      const [row] = await tx.insert(t.defaultDistance).values(values).returning({ id: t.defaultDistance.id });
      await logChange(tx, actor, "default_distance", "created", row!.id, values);
      return { id: row!.id };
    }
    const res = await tx.update(t.defaultDistance).set(values).where(eq(t.defaultDistance.id, id)).returning({ id: t.defaultDistance.id });
    if (!res.length) throw notFound("default distance");
    await logChange(tx, actor, "default_distance", "updated", id, values);
    return { id };
  });
}
