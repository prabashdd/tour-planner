import { and, asc, desc, eq, or } from "drizzle-orm";
import { z } from "zod";
import { hasPermission, PERMISSIONS, type SessionUser } from "@/modules/identity";
import { namesForQuotations } from "@/modules/identity/server";
import { DomainError, zodFieldErrors } from "@/modules/shared";
import { audit, getDb } from "@/modules/shared/server";
import { addDaysIso, daysBetween, isIsoDate, planSchema, tripNights, type Plan } from "./plan";
import { packageTemplate, quotation } from "./schema";
import { canView } from "./access";
import { createQuotation, recordEvent } from "./service";

/**
 * My Packages (FR-15): a completed plan kept as the starting point for a new quotation for a different client.
 * What is client-specific (name, notes, nationality, flights, promotion) is removed; what was chosen (destinations and nights, hotels and rooms, meals,
 * vehicle and guide, activities) stays, and every date in it moves with the new start date.
 */

const forbidden = () => new DomainError("forbidden", "You do not have permission to do that.");
const notFound = () => new DomainError("not_found", "That package does not exist.");

/** The plan as a template: nothing about the client. Dates stay as they were; applying a package shifts them all by the difference to the new start date. */
export function templatePlan(plan: Plan): Plan {
  return planSchema.parse({
    ...plan,
    clientName: "",
    notes: "",
    nationality: null,
    arrival: { flight: "", time: null, pointId: plan.arrival.pointId },
    departure: { flight: "", time: null, pointId: plan.departure.pointId },
    promotionId: null,
  });
}

/** Move every date in a plan by whole days, so a package fits a new trip start. */
export function shiftPlan(plan: Plan, startDate: string): Plan {
  if (!plan.startDate) throw new DomainError("invalid", "The package has no dates to move.");
  const delta = daysBetween(plan.startDate, startDate);
  const move = (d: string) => addDaysIso(d, delta);
  const nights = tripNights(plan);
  return planSchema.parse({
    ...plan,
    startDate,
    endDate: nights === null ? null : addDaysIso(startDate, nights),
    days: plan.days.map((d) => ({ ...d, date: move(d.date) })),
    activities: plan.activities.map((a) => ({ ...a, date: move(a.date) })),
    dayNotes: plan.dayNotes.map((n) => ({ ...n, date: move(n.date) })),
    transport: { ...plan.transport, extraKm: plan.transport.extraKm.map((e) => ({ ...e, date: move(e.date) })) },
  });
}

const saveSchema = z.object({
  name: z.string().trim().min(1, "Give the package a name").max(120),
  description: z.string().trim().max(500).default(""),
  shared: z.boolean().default(false),
});

export type PackageView = {
  id: number;
  name: string;
  description: string;
  ownerId: string;
  ownerName: string;
  mine: boolean;
  shared: boolean;
  nights: number | null;
  tripType: string;
  destinationIds: number[];
  guests: { adults: number; kids: number; infants: number };
  createdAt: Date;
};

/** Save a completed quotation's plan as a package. The Agent or Head Office who can see the quotation; only Head Office can share one with everybody. */
export async function savePackage(actor: SessionUser, quotationId: number, input: z.input<typeof saveSchema>): Promise<{ id: number }> {
  if (!hasPermission(actor, PERMISSIONS.PACKAGES_MANAGE)) throw forbidden();
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) throw new DomainError("invalid", "Check the package details.", zodFieldErrors(parsed.error));
  const db = getDb();
  const [row] = await db.select().from(quotation).where(eq(quotation.id, quotationId)).limit(1);
  if (!row || !canView(actor, row)) throw new DomainError("not_found", "That quotation does not exist.");
  const plan = planSchema.parse(row.plan);
  const priced = row.priced as { complete?: boolean } | null;
  if (!priced?.complete || !plan.startDate) throw new DomainError("state", "Only a completed trip plan can be saved as a package. Finish the missing items first.");
  if (parsed.data.shared && actor.role !== "ADMIN") throw new DomainError("forbidden", "Only Head Office can share a package with everyone.");
  return db.transaction(async (tx) => {
    const [saved] = await tx.insert(packageTemplate).values({ ownerId: actor.id, name: parsed.data.name, description: parsed.data.description, plan: templatePlan(plan), shared: parsed.data.shared }).returning({ id: packageTemplate.id });
    await audit(tx, { actor: actor.id, action: "package.saved", subjectType: "package", subjectId: String(saved!.id), detail: { fromQuotation: quotationId } });
    return { id: saved!.id };
  });
}

/** The packages a person may use: their own and the ones Head Office shared (Head Office sees all). */
export async function listPackages(actor: SessionUser): Promise<PackageView[]> {
  if (!hasPermission(actor, PERMISSIONS.PACKAGES_MANAGE)) throw forbidden();
  const rows = await getDb()
    .select()
    .from(packageTemplate)
    .where(actor.role === "ADMIN" ? undefined : or(eq(packageTemplate.ownerId, actor.id), eq(packageTemplate.shared, true)))
    .orderBy(desc(packageTemplate.updatedAt), asc(packageTemplate.name));
  const names = await namesForQuotations(actor, rows.map((r) => r.ownerId), { authorizedByQuotation: true });
  return rows.map((r) => {
    const plan = planSchema.parse(r.plan);
    return {
      id: r.id,
      name: r.name,
      description: r.description,
      ownerId: r.ownerId,
      ownerName: names.get(r.ownerId) ?? "Unknown",
      mine: r.ownerId === actor.id,
      shared: r.shared,
      nights: tripNights(plan),
      tripType: plan.tripType,
      destinationIds: plan.destinations.map((d) => d.destinationId),
      guests: { adults: plan.adults, kids: plan.kidAges.length, infants: plan.infants },
      createdAt: r.createdAt,
    };
  });
}

async function loadVisible(actor: SessionUser, id: number) {
  if (!hasPermission(actor, PERMISSIONS.PACKAGES_MANAGE)) throw forbidden();
  const [row] = await getDb().select().from(packageTemplate).where(and(eq(packageTemplate.id, id))).limit(1);
  if (!row || !(actor.role === "ADMIN" || row.ownerId === actor.id || row.shared)) throw notFound();
  return row;
}

/** FR-15.2: start a new Draft from a package, for a new client, with the trip starting on `startDate`. */
export async function applyPackage(actor: SessionUser, id: number, startDate: string): Promise<{ id: number }> {
  if (!hasPermission(actor, PERMISSIONS.QUOTATION_CREATE)) throw forbidden();
  const row = await loadVisible(actor, id);
  if (!isIsoDate(startDate)) throw new DomainError("invalid", "Choose the date the trip starts.", { startDate: "Use a date like 2027-01-31" });
  if (startDate < new Date().toISOString().slice(0, 10)) throw new DomainError("invalid", "The trip must start today or later.", { startDate: "Choose a date that has not passed" });
  const plan = shiftPlan(planSchema.parse(row.plan), startDate);
  const created = await createQuotation(actor, plan);
  await recordEvent(getDb(), created.id, actor.id, "FROM_PACKAGE", `Started from the package "${row.name}"`);
  return created;
}

/** The owner (or Head Office) removes a package. Quotations already made from it are not affected. */
export async function deletePackage(actor: SessionUser, id: number): Promise<void> {
  const row = await loadVisible(actor, id);
  if (!(actor.role === "ADMIN" || row.ownerId === actor.id)) throw forbidden();
  await getDb().transaction(async (tx) => {
    await tx.delete(packageTemplate).where(eq(packageTemplate.id, id));
    await audit(tx, { actor: actor.id, action: "package.deleted", subjectType: "package", subjectId: String(id), detail: { name: row.name } });
  });
}
