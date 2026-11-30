/**
 * Technical visits (ADR 0062): the places a group is taken to see (a tea factory, a spice garden, a gem museum) that cost nothing and are mostly visited on the
 * way, and the categories they belong to. Reference data Head Office keeps; the tour planner does not offer them yet.
 */
import { asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { DomainError } from "@/modules/shared";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import { check, duplicate, logChange, notFound } from "./manage-common";
import * as t from "./schema";

// ---------------------------------------------------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------------------------------------------------

export type TechnicalVisitCategory = typeof t.technicalVisitCategory.$inferSelect;

export async function listTechnicalVisitCategories(db: DbOrTx = getDb()): Promise<TechnicalVisitCategory[]> {
  return db.select().from(t.technicalVisitCategory).orderBy(asc(t.technicalVisitCategory.code));
}

const categorySchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Enter a code")
    .max(40, "At most 40 characters")
    .transform((v) => v.toUpperCase()),
  description: z.string().trim().min(1, "Enter a description").max(120, "At most 120 characters"),
  active: z.boolean(),
});
export type TechnicalVisitCategoryInput = z.input<typeof categorySchema>;

export async function saveTechnicalVisitCategory(actor: string, id: number | null, input: TechnicalVisitCategoryInput): Promise<{ id: number }> {
  const v = check(categorySchema, input);
  return getDb().transaction(async (tx) => {
    try {
      if (id === null) {
        const [row] = await tx.insert(t.technicalVisitCategory).values(v).returning({ id: t.technicalVisitCategory.id });
        await logChange(tx, actor, "technical_visit_category", "created", row!.id, v);
        return { id: row!.id };
      }
      const res = await tx.update(t.technicalVisitCategory).set(v).where(eq(t.technicalVisitCategory.id, id)).returning({ id: t.technicalVisitCategory.id });
      if (!res.length) throw notFound("category");
      await logChange(tx, actor, "technical_visit_category", "updated", id, v);
      return { id };
    } catch (error) {
      return duplicate(error, "code", "A category with this code already exists.");
    }
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Places
// ---------------------------------------------------------------------------------------------------------------------

export type TechnicalVisitPlace = {
  id: number;
  name: string;
  categoryId: number;
  categoryCode: string;
  categoryActive: boolean;
  location: string;
  /** The street address and the telephone number, as the office has them; blank when not known (ADR 0064). */
  address: string;
  phone: string;
  routeKind: "EN_ROUTE" | "IN_CITY";
  fromDestinationId: number;
  fromName: string;
  toDestinationId: number | null;
  toName: string | null;
  active: boolean;
  /** When it fits, in words: "Done en route from Colombo to Kandy or vice-versa" or "Done in Colombo". */
  done: string;
};

export const doneText = (kind: "EN_ROUTE" | "IN_CITY", from: string, to: string | null): string => (kind === "EN_ROUTE" ? `Done en route from ${from} to ${to ?? "?"} or vice-versa` : `Done in ${from}`);

export async function listTechnicalVisitPlaces(db: DbOrTx = getDb()): Promise<TechnicalVisitPlace[]> {
  const fromName = sql<string>`(select d.name from masterdata.destination d where d.id = ${t.technicalVisitPlace.fromDestinationId})`;
  const toName = sql<string | null>`(select d.name from masterdata.destination d where d.id = ${t.technicalVisitPlace.toDestinationId})`;
  const rows = await db
    .select({ p: t.technicalVisitPlace, categoryCode: t.technicalVisitCategory.code, categoryActive: t.technicalVisitCategory.active, fromName, toName })
    .from(t.technicalVisitPlace)
    .innerJoin(t.technicalVisitCategory, eq(t.technicalVisitCategory.id, t.technicalVisitPlace.categoryId))
    .orderBy(asc(t.technicalVisitCategory.code), asc(t.technicalVisitPlace.name));
  return rows.map((r) => {
    const kind = r.p.routeKind as "EN_ROUTE" | "IN_CITY";
    return {
      id: r.p.id,
      name: r.p.name,
      categoryId: r.p.categoryId,
      categoryCode: r.categoryCode,
      categoryActive: r.categoryActive,
      location: r.p.location,
      address: r.p.address,
      phone: r.p.phone,
      routeKind: kind,
      fromDestinationId: r.p.fromDestinationId,
      fromName: r.fromName,
      toDestinationId: r.p.toDestinationId,
      toName: r.toName,
      active: r.p.active,
      done: doneText(kind, r.fromName, r.toName),
    };
  });
}

const placeSchema = z.object({
  name: z.string().trim().min(1, "Enter the name").max(120, "At most 120 characters"),
  categoryId: z.number({ error: "Choose a category" }).int().positive("Choose a category"),
  location: z.string().trim().min(1, "Enter the town").max(80, "At most 80 characters"),
  address: z.string().trim().max(300, "At most 300 characters").default(""),
  phone: z.string().trim().max(80, "At most 80 characters").default(""),
  routeKind: z.enum(["EN_ROUTE", "IN_CITY"], { error: "Choose when it is done" }),
  fromDestinationId: z.number({ error: "Choose a destination" }).int().positive("Choose a destination"),
  toDestinationId: z.number().int().positive().nullable(),
  active: z.boolean(),
});
export type TechnicalVisitPlaceInput = z.input<typeof placeSchema>;

export async function saveTechnicalVisitPlace(actor: string, id: number | null, input: TechnicalVisitPlaceInput): Promise<{ id: number }> {
  const v = check(placeSchema, input);
  if (v.routeKind === "EN_ROUTE") {
    if (v.toDestinationId === null) throw new DomainError("invalid", "Choose the other end of the route.", { toDestinationId: "Choose the other end of the route" });
    if (v.toDestinationId === v.fromDestinationId) throw new DomainError("invalid", "The two ends of a route must be different places.", { toDestinationId: "Choose a different destination" });
  }
  const values = { ...v, toDestinationId: v.routeKind === "IN_CITY" ? null : v.toDestinationId }; // a place done in one destination has no other end
  return getDb().transaction(async (tx) => {
    const [category] = await tx.select({ id: t.technicalVisitCategory.id }).from(t.technicalVisitCategory).where(eq(t.technicalVisitCategory.id, v.categoryId)).limit(1);
    if (!category) throw new DomainError("not_found", "That category does not exist.", { categoryId: "Choose a category" });
    const ends = [values.fromDestinationId, ...(values.toDestinationId === null ? [] : [values.toDestinationId])];
    for (const d of ends) {
      const [found] = await tx.select({ id: t.destination.id }).from(t.destination).where(eq(t.destination.id, d)).limit(1);
      if (!found) throw new DomainError("not_found", "That destination does not exist.", { fromDestinationId: "Choose a destination" });
    }
    try {
      if (id === null) {
        const [row] = await tx.insert(t.technicalVisitPlace).values(values).returning({ id: t.technicalVisitPlace.id });
        await logChange(tx, actor, "technical_visit_place", "created", row!.id, { name: v.name, category: v.categoryId, route: v.routeKind });
        return { id: row!.id };
      }
      const res = await tx.update(t.technicalVisitPlace).set(values).where(eq(t.technicalVisitPlace.id, id)).returning({ id: t.technicalVisitPlace.id });
      if (!res.length) throw notFound("place");
      await logChange(tx, actor, "technical_visit_place", "updated", id, { name: v.name, category: v.categoryId, route: v.routeKind, active: v.active });
      return { id };
    } catch (error) {
      return duplicate(error, "name", "A place with this name already exists.");
    }
  });
}
