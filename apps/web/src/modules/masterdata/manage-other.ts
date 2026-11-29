/** Head Office edits: seasons (FR-17.6), info articles (FR-16), restaurants, site-tour packages (FR-17.5) and promotions (FR-19). */
import { and, asc, desc, eq, ilike, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { DomainError, parseUsd, toDecimalString } from "@/modules/shared";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import { RESTAURANT_CATEGORIES } from "./restaurant-categories";
import { check, duplicate, logChange, notFound } from "./manage-common";
import { addDays, setRateInTx } from "./rates";
import * as t from "./schema";

const text = (max: number) => z.string().trim().min(1, "Required").max(max, `At most ${max} characters`);
const date = z
  .string({ error: "Enter a date" })
  .trim()
  .refine((v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), "Use a date like 2027-01-31");

// ---------------------------------------------------------------------------------------------------------------------
// Seasons
// ---------------------------------------------------------------------------------------------------------------------

const monthDay = z
  .string({ error: "Enter a day" })
  .trim()
  .refine((v) => /^\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`2024-${v}T00:00:00Z`)) && new Date(`2024-${v}T00:00:00Z`).toISOString().slice(5, 10) === v, "Use month and day like 04-01");

const seasonSchema = z.object({ name: text(40), startMd: monthDay, endMd: monthDay });
export type SeasonInput = z.input<typeof seasonSchema>;

function daysOf(startMd: string, endMd: string): Set<string> {
  const out = new Set<string>();
  const d = new Date(`2024-${startMd}T00:00:00Z`);
  for (let i = 0; i < 366; i++) {
    const md = d.toISOString().slice(5, 10);
    out.add(md);
    if (md === endMd) break;
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

/** A season is a yearly date range; ranges of different seasons must not overlap (a date has one season). STANDARD is the all-year fallback and has no range. */
export async function saveSeason(actor: string, id: number | null, input: SeasonInput): Promise<{ id: number }> {
  const v = check(seasonSchema, input);
  return getDb().transaction(async (tx) => {
    const all = await tx.select().from(t.season);
    const self = id === null ? null : all.find((s) => s.id === id);
    if (id !== null && !self) throw notFound("season");
    if (self?.code === "STANDARD") throw new DomainError("fixed", "Standard is the all-year fallback and has no date range.");
    const mine = daysOf(v.startMd, v.endMd);
    for (const other of all) {
      if (other.id === id || !other.startMd || !other.endMd) continue;
      const clash = [...daysOf(other.startMd, other.endMd)].find((d) => mine.has(d));
      if (clash) throw new DomainError("overlap", `These dates overlap ${other.name} (for example ${clash}).`, { startMd: `Overlaps ${other.name}` });
    }
    try {
      if (id === null) {
        const code = v.name.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "");
        const [row] = await tx.insert(t.season).values({ code, name: v.name, startMd: v.startMd, endMd: v.endMd }).returning({ id: t.season.id });
        await logChange(tx, actor, "season", "created", row!.id, v);
        return { id: row!.id };
      }
      await tx.update(t.season).set({ name: v.name, startMd: v.startMd, endMd: v.endMd }).where(eq(t.season.id, id));
      await logChange(tx, actor, "season", "updated", id, { from: { start: self!.startMd, end: self!.endMd }, to: v });
      return { id };
    } catch (e) {
      return duplicate(e, "name", "A season with this name already exists.");
    }
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Info articles
// ---------------------------------------------------------------------------------------------------------------------

export const INFO_CATEGORIES = ["GENERAL", "DESTINATION", "HOTEL", "ACTIVITY", "TRANSPORT", "GUIDE", "TRAVEL_TIP", "VISA", "WEATHER"] as const;
export type InfoCategory = (typeof INFO_CATEGORIES)[number];

const infoSchema = z.object({
  category: z.enum(INFO_CATEGORIES, { error: "Choose a category" }),
  destinationId: z.number().int().positive().nullable(),
  title: text(200),
  body: text(20000),
  published: z.boolean(),
});
export type InfoInput = z.input<typeof infoSchema>;

export async function saveInfoArticle(actor: string, id: number | null, input: InfoInput): Promise<{ id: number }> {
  const v = check(infoSchema, input);
  return getDb().transaction(async (tx) => {
    if (v.destinationId !== null) {
      const [d] = await tx.select({ id: t.destination.id }).from(t.destination).where(eq(t.destination.id, v.destinationId)).limit(1);
      if (!d) throw new DomainError("not_found", "That destination does not exist.", { destinationId: "Choose a destination" });
    }
    if (id === null) {
      const [row] = await tx.insert(t.infoArticle).values(v).returning({ id: t.infoArticle.id });
      await logChange(tx, actor, "info_article", "created", row!.id, { title: v.title });
      return { id: row!.id };
    }
    const res = await tx.update(t.infoArticle).set(v).where(eq(t.infoArticle.id, id)).returning({ id: t.infoArticle.id });
    if (!res.length) throw notFound("article");
    await logChange(tx, actor, "info_article", "updated", id, { title: v.title, published: v.published });
    return { id };
  });
}

export async function deleteInfoArticle(actor: string, id: number): Promise<void> {
  await getDb().transaction(async (tx) => {
    const res = await tx.delete(t.infoArticle).where(eq(t.infoArticle.id, id)).returning({ title: t.infoArticle.title });
    if (!res.length) throw notFound("article");
    await logChange(tx, actor, "info_article", "deleted", id, { title: res[0]!.title });
  });
}

export async function listInfoArticles(
  input: { q?: string; category?: InfoCategory; destinationId?: number; page?: number; pageSize?: number },
  db: DbOrTx = getDb(),
) {
  const pageSize = input.pageSize ?? 25;
  const page = Math.max(input.page ?? 1, 1);
  const where = and(
    input.q ? ilike(t.infoArticle.title, `%${input.q}%`) : undefined,
    input.category ? eq(t.infoArticle.category, input.category) : undefined,
    input.destinationId ? eq(t.infoArticle.destinationId, input.destinationId) : undefined,
  );
  const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(t.infoArticle).where(where);
  const items = await db
    .select({ id: t.infoArticle.id, title: t.infoArticle.title, category: t.infoArticle.category, published: t.infoArticle.published, destination: t.destination.name, length: sql<number>`length(${t.infoArticle.body})::int` })
    .from(t.infoArticle)
    .leftJoin(t.destination, eq(t.destination.id, t.infoArticle.destinationId))
    .where(where)
    .orderBy(asc(t.infoArticle.title))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  return { items, total: n, page, pageSize };
}

export async function getInfoArticle(id: number, db: DbOrTx = getDb()) {
  const [row] = await db.select().from(t.infoArticle).where(eq(t.infoArticle.id, id)).limit(1);
  return row ?? null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Restaurants
// ---------------------------------------------------------------------------------------------------------------------

const restaurantSchema = z.object({
  name: text(160),
  destinationId: z.number({ error: "Choose a destination" }).int().positive("Choose a destination"),
  category: z.enum(RESTAURANT_CATEGORIES, { error: "Choose a category from the list" }).nullish(),
  closedDays: z.array(z.number().int().min(0).max(6)),
  dietaryIds: z.array(z.number().int().positive()),
  active: z.boolean(),
});
export type RestaurantInput = z.input<typeof restaurantSchema>;

export async function saveRestaurant(actor: string, id: number | null, input: RestaurantInput): Promise<{ id: number }> {
  const v = check(restaurantSchema, input);
  return getDb().transaction(async (tx) => {
    const [d] = await tx.select({ id: t.destination.id }).from(t.destination).where(eq(t.destination.id, v.destinationId)).limit(1);
    if (!d) throw new DomainError("not_found", "That destination does not exist.", { destinationId: "Choose a destination" });
    let restaurantId = id;
    if (id === null) {
      const [row] = await tx.insert(t.restaurant).values({ name: v.name, destinationId: v.destinationId, category: v.category ?? null, active: v.active, source: "MANUAL" }).returning({ id: t.restaurant.id });
      restaurantId = row!.id;
      await logChange(tx, actor, "restaurant", "created", restaurantId, { name: v.name });
    } else {
      const res = await tx.update(t.restaurant).set({ name: v.name, destinationId: v.destinationId, category: v.category ?? null, active: v.active }).where(eq(t.restaurant.id, id)).returning({ id: t.restaurant.id });
      if (!res.length) throw notFound("restaurant");
      await logChange(tx, actor, "restaurant", "updated", id, { name: v.name, category: v.category ?? null, active: v.active });
    }
    await tx.delete(t.restaurantClosedDay).where(eq(t.restaurantClosedDay.restaurantId, restaurantId!));
    const days = [...new Set(v.closedDays)];
    if (days.length) await tx.insert(t.restaurantClosedDay).values(days.map((dayOfWeek) => ({ restaurantId: restaurantId!, dayOfWeek })));
    // only the dietary needs offered for recording (ADR 0048); what was recorded for a need no longer offered stays
    const recordable = (await tx.select({ id: t.dietaryCategory.id }).from(t.dietaryCategory).where(and(eq(t.dietaryCategory.active, true), eq(t.dietaryCategory.standard, false)))).map((d) => d.id);
    await tx.delete(t.restaurantDietary).where(and(eq(t.restaurantDietary.restaurantId, restaurantId!), inArray(t.restaurantDietary.dietaryId, [...recordable, 0])));
    const diets = [...new Set(v.dietaryIds)].filter((d) => recordable.includes(d));
    if (diets.length) await tx.insert(t.restaurantDietary).values(diets.map((dietaryId) => ({ restaurantId: restaurantId!, dietaryId })));
    return { id: restaurantId! };
  });
}

export async function listRestaurants(input: { destinationId?: number; q?: string; page?: number; pageSize?: number }, db: DbOrTx = getDb()) {
  const pageSize = input.pageSize ?? 30;
  const page = Math.max(input.page ?? 1, 1);
  const where = and(input.destinationId ? eq(t.restaurant.destinationId, input.destinationId) : undefined, input.q ? ilike(t.restaurant.name, `%${input.q}%`) : undefined);
  const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(t.restaurant).where(where);
  const rows = await db
    .select({ r: t.restaurant, destination: t.destination.name })
    .from(t.restaurant)
    .innerJoin(t.destination, eq(t.destination.id, t.restaurant.destinationId))
    .where(where)
    .orderBy(asc(t.destination.name), asc(t.restaurant.name))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  const ids = rows.map((r) => r.r.id);
  const closed = ids.length ? await db.select().from(t.restaurantClosedDay).where(inArray(t.restaurantClosedDay.restaurantId, ids)) : [];
  const diet = ids.length ? await db.select({ restaurantId: t.restaurantDietary.restaurantId, name: t.dietaryCategory.name }).from(t.restaurantDietary).innerJoin(t.dietaryCategory, eq(t.dietaryCategory.id, t.restaurantDietary.dietaryId)).where(inArray(t.restaurantDietary.restaurantId, ids)) : [];
  return {
    items: rows.map(({ r, destination }) => ({
      id: r.id,
      name: r.name,
      destination,
      category: r.category,
      active: r.active,
      source: r.source,
      closedDays: closed.filter((c) => c.restaurantId === r.id).map((c) => c.dayOfWeek).sort(),
      dietary: diet.filter((d) => d.restaurantId === r.id).map((d) => d.name),
    })),
    total: n,
    page,
    pageSize,
  };
}

export async function getRestaurant(id: number, db: DbOrTx = getDb()) {
  const [row] = await db.select().from(t.restaurant).where(eq(t.restaurant.id, id)).limit(1);
  if (!row) return null;
  const closed = await db.select().from(t.restaurantClosedDay).where(eq(t.restaurantClosedDay.restaurantId, id));
  const diet = await db.select().from(t.restaurantDietary).where(eq(t.restaurantDietary.restaurantId, id));
  return { ...row, closedDays: closed.map((c) => c.dayOfWeek), dietaryIds: diet.map((d) => d.dietaryId) };
}

// ---------------------------------------------------------------------------------------------------------------------
// Site-tour packages
// ---------------------------------------------------------------------------------------------------------------------

const packageSchema = z.object({ name: text(120), attractionIds: z.array(z.number().int().positive()).min(1, "Choose at least one site") });
export type PackageInput = z.input<typeof packageSchema>;

/** A combined ticket covering a list of sites (FR-7.9, FR-17.5). Its price is a PACKAGE rate on the Rates page. */
export async function savePackage(actor: string, id: number | null, input: PackageInput): Promise<{ id: number }> {
  const v = check(packageSchema, input);
  return getDb().transaction(async (tx) => {
    const ids = [...new Set(v.attractionIds)];
    const known = await tx.select({ id: t.attraction.id }).from(t.attraction).where(inArray(t.attraction.id, ids));
    if (known.length !== ids.length) throw new DomainError("not_found", "One of the sites does not exist.", { attractionIds: "Choose from the list" });
    try {
      let packageId = id;
      if (id === null) {
        const [row] = await tx.insert(t.siteTourPackage).values({ name: v.name, source: "MANUAL" }).returning({ id: t.siteTourPackage.id });
        packageId = row!.id;
        await logChange(tx, actor, "package", "created", packageId, { name: v.name });
      } else {
        const res = await tx.update(t.siteTourPackage).set({ name: v.name }).where(eq(t.siteTourPackage.id, id)).returning({ id: t.siteTourPackage.id });
        if (!res.length) throw notFound("package");
        await logChange(tx, actor, "package", "updated", id, { name: v.name, sites: ids.length });
      }
      await tx.delete(t.siteTourPackageSite).where(eq(t.siteTourPackageSite.packageId, packageId!));
      await tx.insert(t.siteTourPackageSite).values(ids.map((attractionId) => ({ packageId: packageId!, attractionId })));
      return { id: packageId! };
    } catch (e) {
      return duplicate(e, "name", "A package with this name already exists.");
    }
  });
}

export async function deletePackage(actor: string, id: number): Promise<void> {
  await getDb().transaction(async (tx) => {
    const res = await tx.delete(t.siteTourPackage).where(eq(t.siteTourPackage.id, id)).returning({ name: t.siteTourPackage.name });
    if (!res.length) throw notFound("package");
    await logChange(tx, actor, "package", "deleted", id, { name: res[0]!.name });
  });
}

export async function listPackages(db: DbOrTx = getDb()) {
  const pkgs = await db.select().from(t.siteTourPackage).orderBy(asc(t.siteTourPackage.name));
  const sites = await db
    .select({ packageId: t.siteTourPackageSite.packageId, id: t.attraction.id, name: t.attraction.name })
    .from(t.siteTourPackageSite)
    .innerJoin(t.attraction, eq(t.attraction.id, t.siteTourPackageSite.attractionId));
  const rates = await db.select().from(t.rate).where(and(eq(t.rate.family, "PACKAGE"), isNull(t.rate.effectiveTo)));
  return pkgs.map((p) => ({
    id: p.id,
    name: p.name,
    source: p.source,
    sites: sites.filter((s) => s.packageId === p.id).map((s) => ({ id: s.id, name: s.name })),
    price: rates.find((r) => r.subjectId === p.id)?.amount ?? null,
  }));
}

// ---------------------------------------------------------------------------------------------------------------------
// Promotions
// ---------------------------------------------------------------------------------------------------------------------

const promotionSchema = z
  .object({
    name: text(120),
    type: z.enum(["PERCENTAGE", "FIXED_AMOUNT", "COMPLIMENTARY"], { error: "Choose a type" }),
    /** For a complimentary offer: what the guest gets (shown on the quotation). */
    description: z.string().trim().max(300, "At most 300 characters").nullish().transform((v) => (v ? v : null)),
    validFrom: date,
    validTo: date,
    minGroupSize: z.number().int().min(1, "At least 1").max(500).nullable(),
    destinationId: z.number().int().positive().nullable(),
    seasonId: z.number().int().positive().nullable(),
    active: z.boolean(),
    /** Percent (for a percentage promotion) or US dollars. Blank on an edit keeps the current value. */
    value: z.string().trim(),
  })
  .refine((v) => v.validTo >= v.validFrom, { path: ["validTo"], message: "Must not be before the start" });
export type PromotionInput = z.input<typeof promotionSchema>;

export async function savePromotion(actor: string, id: number | null, input: PromotionInput): Promise<{ id: number }> {
  const v = check(promotionSchema, input);
  if (v.type === "COMPLIMENTARY" && !v.description) throw new DomainError("invalid", "Say what the guest receives.", { description: "Required for a complimentary offer" });
  let valueCents: number | null = null;
  if (v.type === "COMPLIMENTARY") {
    valueCents = null;
  } else if (v.value !== "") {
    try {
      valueCents = parseUsd(v.value.replace(/,/g, "").replace(/%$/, ""));
    } catch {
      throw new DomainError("invalid", "Enter a number such as 10 or 100.00.", { value: "Enter a number such as 10 or 100.00" });
    }
    if (valueCents <= 0) throw new DomainError("invalid", "The value must be above zero.", { value: "Must be above zero" });
    if (v.type === "PERCENTAGE" && valueCents > 10000) throw new DomainError("invalid", "A percentage cannot be above 100.", { value: "At most 100" });
  } else if (id === null) {
    throw new DomainError("invalid", "Enter the value of the promotion.", { value: "Required" });
  }
  return getDb().transaction(async (tx) => {
    const base = { name: v.name, type: v.type, description: v.type === "COMPLIMENTARY" ? v.description : null, validFrom: v.validFrom, validTo: v.validTo, minGroupSize: v.minGroupSize, destinationId: v.destinationId, seasonId: v.seasonId, active: v.active };
    let promotionId = id;
    if (id === null) {
      const [row] = await tx.insert(t.promotion).values({ ...base, source: "MANUAL" }).returning({ id: t.promotion.id });
      promotionId = row!.id;
      await logChange(tx, actor, "promotion", "created", promotionId, { name: v.name });
    } else {
      const res = await tx.update(t.promotion).set(base).where(eq(t.promotion.id, id)).returning({ id: t.promotion.id });
      if (!res.length) throw notFound("promotion");
      await logChange(tx, actor, "promotion", "updated", id, { name: v.name, active: v.active });
    }
    if (valueCents !== null) {
      const [open] = await tx.select().from(t.rate).where(and(eq(t.rate.family, "PROMOTION_VALUE"), eq(t.rate.subjectId, promotionId!), isNull(t.rate.effectiveTo))).limit(1);
      const amount = toDecimalString(valueCents);
      if (!open || open.amount !== amount) {
        const today = new Date().toISOString().slice(0, 10);
        const from = open ? (today > open.effectiveFrom ? today : addDays(open.effectiveFrom, 1)) : "2000-01-01";
        await setRateInTx(tx, actor, { family: "PROMOTION_VALUE", subjectId: promotionId!, amount, currency: v.type === "PERCENTAGE" ? "PERCENT" : "USD", effectiveFrom: from });
      }
    }
    return { id: promotionId! };
  });
}

export async function listPromotions(db: DbOrTx = getDb()) {
  const rows = await db
    .select({ p: t.promotion, destination: t.destination.name, season: t.season.name })
    .from(t.promotion)
    .leftJoin(t.destination, eq(t.destination.id, t.promotion.destinationId))
    .leftJoin(t.season, eq(t.season.id, t.promotion.seasonId))
    .orderBy(desc(t.promotion.active), asc(t.promotion.name));
  const values = await db.select().from(t.rate).where(and(eq(t.rate.family, "PROMOTION_VALUE"), isNull(t.rate.effectiveTo)));
  return rows.map(({ p, destination, season }) => ({ ...p, destination, season, value: values.find((v) => v.subjectId === p.id)?.amount ?? null }));
}

export async function getPromotion(id: number, db: DbOrTx = getDb()) {
  const [p] = await db.select().from(t.promotion).where(eq(t.promotion.id, id)).limit(1);
  if (!p) return null;
  const [v] = await db.select().from(t.rate).where(and(eq(t.rate.family, "PROMOTION_VALUE"), eq(t.rate.subjectId, id), isNull(t.rate.effectiveTo))).limit(1);
  return { ...p, value: v?.amount ?? null };
}
