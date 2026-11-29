/** Head Office edits: vehicle types, vehicles, drivers, guides, and nationalities. */
import { asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { DomainError } from "@/modules/shared";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import { check, duplicate, logChange, notFound } from "./manage-common";
import * as t from "./schema";

const text = (max: number) => z.string().trim().min(1, "Required").max(max, `At most ${max} characters`);
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `At most ${max} characters`)
    .transform((v) => (v === "" ? null : v))
    .nullable();
const isoDate = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .refine((v) => v === null || (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`))), "Use a date like 2027-01-31");

// ---------------------------------------------------------------------------------------------------------------------
// Vehicle types
// ---------------------------------------------------------------------------------------------------------------------

const vehicleTypeSchema = z
  .object({
    name: text(60),
    minCapacity: z.number({ error: "Enter a number" }).int().min(1, "At least 1").max(100),
    maxCapacity: z.number({ error: "Enter a number" }).int().min(1, "At least 1").max(100),
    suggestMaxCapacity: z.number({ error: "Enter a number" }).int().min(1, "At least 1").max(100).nullish().transform((v) => v ?? null),
    guideRule: z.enum(["OPTIONAL", "NATIONAL_COMPULSORY"], { error: "Choose a guide rule" }),
    /** The expressway category the vehicle pays the toll by; left out, a new type is Category 1 and an old one keeps its category (ADR 0056). */
    expresswayCategory: z.number({ error: "Choose a category" }).int().min(1, "Choose a category").max(3, "Choose a category").nullish().transform((v) => v ?? undefined),
  })
  .refine((v) => v.maxCapacity >= v.minCapacity, { path: ["maxCapacity"], message: "Must be at least the minimum" })
  .refine((v) => v.suggestMaxCapacity === null || (v.suggestMaxCapacity >= v.minCapacity && v.suggestMaxCapacity <= v.maxCapacity), { path: ["suggestMaxCapacity"], message: "Must be between the smallest and largest group" });
export type VehicleTypeInput = z.input<typeof vehicleTypeSchema>;

export async function saveVehicleType(actor: string, id: number | null, input: VehicleTypeInput): Promise<{ id: number }> {
  const v = check(vehicleTypeSchema, input);
  return getDb().transaction(async (tx) => {
    try {
      if (id === null) {
        const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`coalesce(max(${t.vehicleType.sort}), 0)::int` }).from(t.vehicleType);
        const [row] = await tx.insert(t.vehicleType).values({ ...v, sort: n + 1 }).returning({ id: t.vehicleType.id });
        await logChange(tx, actor, "vehicle_type", "created", row!.id, v);
        return { id: row!.id };
      }
      const res = await tx.update(t.vehicleType).set(v).where(eq(t.vehicleType.id, id)).returning({ id: t.vehicleType.id });
      if (!res.length) throw notFound("vehicle type");
      await logChange(tx, actor, "vehicle_type", "updated", id, v);
      return { id };
    } catch (e) {
      return duplicate(e, "name", "A vehicle type with this name already exists.");
    }
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Vehicles
// ---------------------------------------------------------------------------------------------------------------------

const vehicleSchema = z.object({
  registrationNo: text(20).transform((v) => v.toUpperCase()),
  typeId: z.number({ error: "Choose a type" }).int().positive("Choose a type"),
  seatingCapacity: z.number({ error: "Enter a number" }).int().min(1, "At least 1").max(100),
  method: z.enum(["CONTRACTED", "OWNED"], { error: "Choose one" }),
  ownerName: optText(120),
  insuranceCompany: optText(120),
  policyNumber: optText(60),
  insuranceExpiry: isoDate,
  revenueLicenseExpiry: isoDate,
  driverId: z.number().int().positive().nullable(),
  active: z.boolean(),
});
export type VehicleInput = z.input<typeof vehicleSchema>;

export async function saveVehicle(actor: string, id: number | null, input: VehicleInput): Promise<{ id: number }> {
  const v = check(vehicleSchema, input);
  return getDb().transaction(async (tx) => {
    const [type] = await tx.select().from(t.vehicleType).where(eq(t.vehicleType.id, v.typeId)).limit(1);
    if (!type) throw new DomainError("not_found", "That vehicle type does not exist.", { typeId: "Choose a type" });
    if (v.seatingCapacity > type.maxCapacity) {
      throw new DomainError("capacity", `A ${type.name} seats at most ${type.maxCapacity}.`, { seatingCapacity: `At most ${type.maxCapacity} for a ${type.name}` });
    }
    if (v.driverId !== null) {
      const [d] = await tx.select({ id: t.driver.id }).from(t.driver).where(eq(t.driver.id, v.driverId)).limit(1);
      if (!d) throw new DomainError("not_found", "That driver does not exist.", { driverId: "Choose a driver" });
    }
    try {
      if (id === null) {
        const [row] = await tx.insert(t.vehicle).values(v).returning({ id: t.vehicle.id });
        await logChange(tx, actor, "vehicle", "created", row!.id, { registrationNo: v.registrationNo });
        return { id: row!.id };
      }
      const res = await tx.update(t.vehicle).set(v).where(eq(t.vehicle.id, id)).returning({ id: t.vehicle.id });
      if (!res.length) throw notFound("vehicle");
      await logChange(tx, actor, "vehicle", "updated", id, { registrationNo: v.registrationNo, active: v.active });
      return { id };
    } catch (e) {
      return duplicate(e, "registrationNo", "A vehicle with this registration number already exists.");
    }
  });
}

export async function getVehicle(id: number, db: DbOrTx = getDb()) {
  const [row] = await db.select().from(t.vehicle).where(eq(t.vehicle.id, id)).limit(1);
  return row ?? null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Drivers
// ---------------------------------------------------------------------------------------------------------------------

const driverSchema = z.object({
  name: text(120),
  shortName: optText(40),
  phone: optText(40),
  licenseNo: optText(40),
  role: z.enum(["DRIVER", "ASSISTANT"], { error: "Choose a role" }),
  isChauffeurGuide: z.boolean(),
  active: z.boolean(),
});
export type DriverInput = z.input<typeof driverSchema>;

export async function saveDriver(actor: string, id: number | null, input: DriverInput): Promise<{ id: number }> {
  const v = check(driverSchema, input);
  return getDb().transaction(async (tx) => {
    if (id === null) {
      const [row] = await tx.insert(t.driver).values(v).returning({ id: t.driver.id });
      await logChange(tx, actor, "driver", "created", row!.id, { name: v.name });
      return { id: row!.id };
    }
    const res = await tx.update(t.driver).set(v).where(eq(t.driver.id, id)).returning({ id: t.driver.id });
    if (!res.length) throw notFound("driver");
    await logChange(tx, actor, "driver", "updated", id, { name: v.name, active: v.active });
    return { id };
  });
}

export async function getDriver(id: number, db: DbOrTx = getDb()) {
  const [row] = await db.select().from(t.driver).where(eq(t.driver.id, id)).limit(1);
  return row ?? null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Guides
// ---------------------------------------------------------------------------------------------------------------------

const guideSchema = z.object({
  guideNo: text(30),
  name: text(120),
  phone: optText(40),
  email: optText(120).refine((v) => v === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Enter a valid email"),
  town: optText(80),
  languageIds: z.array(z.number().int().positive()),
  active: z.boolean(),
});
export type GuideInput = z.input<typeof guideSchema>;

export async function saveGuide(actor: string, id: number | null, input: GuideInput): Promise<{ id: number }> {
  const v = check(guideSchema, input);
  const { languageIds, ...fields } = v;
  return getDb().transaction(async (tx) => {
    try {
      let guideId = id;
      if (id === null) {
        const [row] = await tx.insert(t.guide).values({ ...fields, guideType: "NATIONAL_GUIDE" }).returning({ id: t.guide.id });
        guideId = row!.id;
        await logChange(tx, actor, "guide", "created", guideId, { guideNo: v.guideNo });
      } else {
        const res = await tx.update(t.guide).set(fields).where(eq(t.guide.id, id)).returning({ id: t.guide.id });
        if (!res.length) throw notFound("guide");
        await logChange(tx, actor, "guide", "updated", id, { guideNo: v.guideNo, active: v.active });
      }
      await tx.delete(t.guideLanguage).where(eq(t.guideLanguage.guideId, guideId!));
      const ids = [...new Set(languageIds)];
      if (ids.length) {
        const known = await tx.select({ id: t.language.id }).from(t.language).where(inArray(t.language.id, ids));
        if (known.length !== ids.length) throw new DomainError("not_found", "One of the languages does not exist.", { languageIds: "Choose from the list" });
        await tx.insert(t.guideLanguage).values(ids.map((languageId) => ({ guideId: guideId!, languageId })));
      }
      return { id: guideId! };
    } catch (e) {
      return duplicate(e, "guideNo", "A guide with this number already exists.");
    }
  });
}

export async function getGuide(id: number, db: DbOrTx = getDb()) {
  const [row] = await db.select().from(t.guide).where(eq(t.guide.id, id)).limit(1);
  if (!row) return null;
  const langs = await db.select({ id: t.guideLanguage.languageId }).from(t.guideLanguage).where(eq(t.guideLanguage.guideId, id));
  return { ...row, languageIds: langs.map((l) => l.id) };
}

export async function listLanguages(db: DbOrTx = getDb()) {
  return db.select().from(t.language).orderBy(asc(t.language.name));
}

const languageSchema = z.object({ name: text(60) });
export async function createLanguage(actor: string, input: z.input<typeof languageSchema>): Promise<{ id: number }> {
  const v = check(languageSchema, input);
  return getDb().transaction(async (tx) => {
    try {
      const [row] = await tx.insert(t.language).values(v).returning({ id: t.language.id });
      await logChange(tx, actor, "language", "created", row!.id, v);
      return { id: row!.id };
    } catch (e) {
      return duplicate(e, "name", "That language already exists.");
    }
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Nationalities
// ---------------------------------------------------------------------------------------------------------------------

const nationalitySchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2,3}$/, "Use the 2 or 3 letter country code, for example GB"),
  name: text(80),
  feeClass: z.enum(["LOCAL", "SAARC", "FOREIGN"], { error: "Choose a class" }),
  market: optText(40).transform((v) => (v === null ? null : v.toUpperCase().replace(/[\s-]+/g, "_"))),
  active: z.boolean(),
});
export type NationalityInput = z.input<typeof nationalitySchema>;

/** Create (code not yet used) or update the nationality with this code. Real data takes over a DEMO row with the same code. */
export async function saveNationality(actor: string, input: NationalityInput): Promise<void> {
  const v = check(nationalitySchema, input);
  await getDb().transaction(async (tx) => {
    const [old] = await tx.select().from(t.nationality).where(eq(t.nationality.code, v.code)).limit(1);
    if (old) {
      await tx.update(t.nationality).set({ name: v.name, feeClass: v.feeClass, market: v.market, active: v.active, source: "MANUAL" }).where(eq(t.nationality.code, v.code));
      await logChange(tx, actor, "nationality", "updated", v.code, { from: { feeClass: old.feeClass, market: old.market, active: old.active }, to: v });
    } else {
      await tx.insert(t.nationality).values({ ...v, source: "MANUAL" });
      await logChange(tx, actor, "nationality", "created", v.code, v);
    }
  });
}
