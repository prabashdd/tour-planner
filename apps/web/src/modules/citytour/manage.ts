import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDestinationInfo, markCityTourAvailable } from "@/modules/masterdata/server";
import { DomainError, parseUsd, zodFieldErrors, type Cents } from "@/modules/shared";
import { audit, getDb } from "@/modules/shared/server";
import * as t from "./schema";

/** Head Office edits: a city tour with its stops, saved together. */

const text = (max: number) => z.string().trim().min(1, "Required").max(max, `At most ${max} characters`);

/** A fee as typed ("24", "24.50", "$2", "FOC"): blank = not entered. Dollars in, cents out. */
const fee = z
  .string()
  .trim()
  .transform((v, ctx): Cents | null => {
    if (v === "") return null;
    if (/^(foc|free|-)$/i.test(v)) return 0;
    try {
      const cents = parseUsd(v);
      if (cents < 0) throw new RangeError("negative");
      return cents;
    } catch {
      ctx.addIssue({ code: "custom", message: "Use an amount like 24 or 24.50" });
      return z.NEVER;
    }
  });

const monthList = z.array(z.number().int().min(1).max(12)).default([]);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `At most ${max} characters`)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

const stopSchema = z.object({
  /** The stop's id when it already exists: keeps a quotation's ticked on-request stop pointing at the same stop. */
  id: z.number().int().positive().optional(),
  name: text(120),
  kind: z.enum(["DEFAULT", "ON_REQUEST"], { error: "Choose always or on request" }),
  /** The Foreign adult fee; 0 (or "FOC") = free. */
  foreign: fee.refine((v) => v !== null, "Enter the Foreign fee, or 0 if the stop is free"),
  foreignChild: fee.default(null),
  saarc: fee.default(null),
  saarcChild: fee.default(null),
  local: fee.default(null),
  localChild: fee.default(null),
  group: fee.default(null),
  groupSize: z.number().int().min(1, "At least 1").max(60, "At most 60").nullable().default(null),
  taxIncluded: z.boolean().default(false),
  chargeKind: z.enum(["ENTRANCE", "TUK_TUK", "ACTIVITY"]).default("ENTRANCE"),
  paidOnSite: z.boolean().default(false),
  preTicked: z.boolean().default(false),
  months: monthList,
  notes: optionalText(300),
  itineraryText: optionalText(600),
  visitMinutes: z.number().int().min(5, "At least 5 minutes").max(480, "At most 8 hours").nullable().default(null),
});

const tourSchema = z.object({
  destinationId: z.number().int().positive("Choose the destination"),
  alsoDestinationIds: z.array(z.number().int().positive()).default([]),
  name: text(120),
  durationMinutes: z.number().int().min(30, "At least 30 minutes").max(720, "At most 12 hours"),
  /** Blank: no distance. */
  distanceKm: z.number().min(0, "Not below 0").max(1000, "At most 1,000 km").nullable().default(null),
  description: optionalText(1000),
  agentNote: optionalText(600),
  introText: optionalText(600),
  closingText: optionalText(300),
  months: monthList,
  active: z.boolean().default(true),
  sort: z.number().int().min(0).max(9999).default(0),
  stops: z.array(stopSchema).min(1, "Add at least one stop").max(80),
});

export type CityTourInput = z.input<typeof tourSchema>;

function check<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new DomainError("invalid", "Please check the highlighted fields.", zodFieldErrors(result.error));
  return result.data;
}

const duplicate = (e: unknown): never => {
  const x = e as { code?: string; cause?: { code?: string } };
  if (x?.code === "23505" || x?.cause?.code === "23505") throw new DomainError("duplicate", "This destination already has a city tour with that name.", { name: "This destination already has a city tour with that name." });
  throw e;
};

/**
 * Create (id = null) or change a city tour with its stops (stops in the order given). The destinations the tour is offered in are marked as having a
 * city tour when they are added, so the planner starts suggesting it; Head Office can turn that off on the destination.
 */
export async function saveCityTour(actor: string, id: number | null, input: CityTourInput): Promise<{ id: number }> {
  const v = check(tourSchema, input);
  const wanted = [v.destinationId, ...v.alsoDestinationIds.filter((d) => d !== v.destinationId)];
  return getDb().transaction(async (tx) => {
    const info = await getDestinationInfo(wanted, tx);
    for (const d of wanted) if (!info.has(d)) throw new DomainError("not_found", "That destination does not exist.", { destinationId: "Choose from the list" });
    try {
      const values = {
        destinationId: v.destinationId,
        name: v.name,
        durationMinutes: v.durationMinutes,
        distanceKm: v.distanceKm === null ? null : (Math.round(v.distanceKm * 10) / 10).toFixed(1),
        description: v.description,
        agentNote: v.agentNote,
        introText: v.introText,
        closingText: v.closingText,
        seasonMonths: v.months,
        active: v.active,
        sort: v.sort,
        updatedAt: new Date(),
      };
      let tourId = id;
      let before: number[] = [];
      if (id === null) {
        const [row] = await tx.insert(t.cityTour).values({ ...values, source: "MANUAL" }).returning({ id: t.cityTour.id });
        tourId = row!.id;
      } else {
        const [old] = await tx.select({ destinationId: t.cityTour.destinationId }).from(t.cityTour).where(eq(t.cityTour.id, id)).limit(1);
        if (!old) throw new DomainError("not_found", "That city tour no longer exists.");
        before = [old.destinationId, ...(await tx.select({ d: t.cityTourDestination.destinationId }).from(t.cityTourDestination).where(eq(t.cityTourDestination.tourId, id))).map((r) => r.d)];
        await tx.update(t.cityTour).set(values).where(eq(t.cityTour.id, id));
      }
      // the other destinations
      await tx.delete(t.cityTourDestination).where(eq(t.cityTourDestination.tourId, tourId!));
      const others = wanted.slice(1);
      if (others.length) await tx.insert(t.cityTourDestination).values(others.map((d) => ({ tourId: tourId!, destinationId: d })));
      await markCityTourAvailable(wanted.filter((d) => !before.includes(d)), tx);

      // the stops, in the order given: an existing one (by id) is updated in place, a new one is added, a missing one is removed
      const existing = new Set((await tx.select({ id: t.cityTourStop.id }).from(t.cityTourStop).where(eq(t.cityTourStop.tourId, tourId!))).map((r) => r.id));
      const kept = new Set<number>();
      for (const [i, s] of v.stops.entries()) {
        const row = {
          sort: i,
          name: s.name,
          kind: s.kind,
          feeForeignCents: s.foreign ?? 0,
          feeForeignChildCents: s.foreignChild,
          feeSaarcCents: s.saarc,
          feeSaarcChildCents: s.saarcChild,
          feeLocalCents: s.local,
          feeLocalChildCents: s.localChild,
          groupFeeCents: s.group,
          groupSize: s.groupSize,
          taxIncluded: s.taxIncluded,
          chargeKind: s.chargeKind,
          paidOnSite: s.paidOnSite,
          preTicked: s.kind === "ON_REQUEST" && s.preTicked,
          seasonMonths: s.months,
          notes: s.notes,
          itineraryText: s.itineraryText,
          visitMinutes: s.visitMinutes,
        };
        if (s.id !== undefined && existing.has(s.id)) {
          await tx.update(t.cityTourStop).set(row).where(eq(t.cityTourStop.id, s.id));
          kept.add(s.id);
        } else {
          await tx.insert(t.cityTourStop).values({ ...row, tourId: tourId! });
        }
      }
      const gone = [...existing].filter((x) => !kept.has(x));
      if (gone.length) await tx.delete(t.cityTourStop).where(inArray(t.cityTourStop.id, gone));
      await audit(tx, { actor, action: id === null ? "citytour.tour_created" : "citytour.tour_updated", subjectType: "city_tour", subjectId: String(tourId), detail: { name: v.name, stops: v.stops.length, destinations: wanted.length } });
      return { id: tourId! };
    } catch (e) {
      return duplicate(e);
    }
  });
}

export async function deleteCityTour(actor: string, id: number): Promise<void> {
  await getDb().transaction(async (tx) => {
    const res = await tx.delete(t.cityTour).where(eq(t.cityTour.id, id)).returning({ name: t.cityTour.name });
    if (!res.length) throw new DomainError("not_found", "That city tour no longer exists.");
    await audit(tx, { actor, action: "citytour.tour_deleted", subjectType: "city_tour", subjectId: String(id), detail: { name: res[0]!.name } });
  });
}
