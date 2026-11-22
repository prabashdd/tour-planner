import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { DomainError, parseUsd, type Cents } from "@/modules/shared";
import { getDb } from "@/modules/shared/server";
import { check, duplicate, logChange, notFound } from "./manage-common";
import * as t from "./schema";

const text = (max: number) => z.string().trim().min(1, "Required").max(max, `At most ${max} characters`);

/** A fee as typed ("24", "24.50", "$2"): blank = not entered. Dollars in, cents out. */
const fee = z
  .string()
  .trim()
  .transform((v, ctx): Cents | null => {
    if (v === "") return null;
    try {
      const cents = parseUsd(v);
      if (cents < 0) throw new RangeError("negative");
      return cents;
    } catch {
      ctx.addIssue({ code: "custom", message: "Use an amount like 24 or 24.50" });
      return z.NEVER;
    }
  });

const stopSchema = z.object({
  /** The stop's id when it already exists: keeps a quotation's ticked on-request stop pointing at the same stop. */
  id: z.number().int().positive().optional(),
  name: text(120),
  kind: z.enum(["DEFAULT", "ON_REQUEST"], { error: "Choose default or on request" }),
  /** Foreign fee; 0 (or "FOC") = free of charge for everyone. */
  foreign: fee.refine((v) => v !== null, "Enter the Foreign fee, or 0 if the stop is free"),
  saarc: fee,
  local: fee,
  taxIncluded: z.boolean().default(false),
});

const tourSchema = z.object({
  destinationId: z.number().int().positive("Choose the destination"),
  name: text(120),
  durationMinutes: z.number().int().min(30, "At least 30 minutes").max(720, "At most 12 hours"),
  description: z.string().trim().max(1000).optional().nullable(),
  active: z.boolean().default(true),
  stops: z.array(stopSchema).min(1, "Add at least one stop").max(60),
});

export type CityTourInput = z.input<typeof tourSchema>;

/**
 * Create (id = null) or change a city tour with its stops (stops in the order given). Creating the first tour of a destination
 * also marks the destination as having a city tour, so the planner starts suggesting it; Head Office can turn that off on the destination.
 */
export async function saveCityTour(actor: string, id: number | null, input: CityTourInput): Promise<{ id: number }> {
  const v = check(tourSchema, input);
  return getDb().transaction(async (tx) => {
    const [dest] = await tx.select({ id: t.destination.id }).from(t.destination).where(eq(t.destination.id, v.destinationId)).limit(1);
    if (!dest) throw new DomainError("not_found", "That destination does not exist.", { destinationId: "Choose from the list" });
    try {
      let tourId = id;
      const values = { destinationId: v.destinationId, name: v.name, durationMinutes: v.durationMinutes, description: v.description?.trim() || null, active: v.active };
      if (id === null) {
        const [row] = await tx.insert(t.cityTour).values({ ...values, source: "MANUAL" }).returning({ id: t.cityTour.id });
        tourId = row!.id;
        await tx.update(t.destination).set({ cityTourAvailable: true }).where(and(eq(t.destination.id, v.destinationId), eq(t.destination.cityTourAvailable, false)));
        await logChange(tx, actor, "city_tour", "created", tourId, { name: v.name, stops: v.stops.length });
      } else {
        const res = await tx.update(t.cityTour).set(values).where(eq(t.cityTour.id, id)).returning({ id: t.cityTour.id });
        if (!res.length) throw notFound("city tour");
        await logChange(tx, actor, "city_tour", "updated", id, { name: v.name, stops: v.stops.length });
      }
      // The stops, in the order given: an existing one (by id) is updated in place, a new one is added, a missing one is removed.
      const existing = new Set((await tx.select({ id: t.cityTourStop.id }).from(t.cityTourStop).where(eq(t.cityTourStop.tourId, tourId!))).map((r) => r.id));
      const kept = new Set<number>();
      for (const [i, s] of v.stops.entries()) {
        const row = { sort: i, name: s.name, kind: s.kind, feeForeignCents: s.foreign ?? 0, feeSaarcCents: s.saarc, feeLocalCents: s.local, taxIncluded: s.taxIncluded };
        if (s.id !== undefined && existing.has(s.id)) {
          await tx.update(t.cityTourStop).set(row).where(eq(t.cityTourStop.id, s.id));
          kept.add(s.id);
        } else {
          await tx.insert(t.cityTourStop).values({ ...row, tourId: tourId! });
        }
      }
      const gone = [...existing].filter((x) => !kept.has(x));
      if (gone.length) await tx.delete(t.cityTourStop).where(inArray(t.cityTourStop.id, gone));
      return { id: tourId! };
    } catch (e) {
      return duplicate(e, "name", "This destination already has a city tour with that name.");
    }
  });
}

export async function deleteCityTour(actor: string, id: number): Promise<void> {
  await getDb().transaction(async (tx) => {
    const res = await tx.delete(t.cityTour).where(eq(t.cityTour.id, id)).returning({ name: t.cityTour.name });
    if (!res.length) throw notFound("city tour");
    await logChange(tx, actor, "city_tour", "deleted", id, { name: res[0]!.name });
  });
}
