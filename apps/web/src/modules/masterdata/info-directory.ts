import { and, asc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import * as t from "./schema";

/**
 * What the Info screen shows Agents (FR-16.1): the reference articles Head Office publishes and read-only directories of destinations, hotels,
 * activities, transport and guides, built from master data. Nothing here prices anything or changes master data. Contact details of guides are left out.
 */

export type InfoArticleView = { id: number; category: string; destinationId: number | null; destinationName: string | null; title: string; body: string };

export async function publishedInfoArticles(input: { q?: string; category?: string; destinationId?: number } = {}, db: DbOrTx = getDb()): Promise<InfoArticleView[]> {
  const like = input.q ? `%${input.q.replace(/[%_\\]/g, (c) => `\\${c}`)}%` : null;
  const rows = await db
    .select({ a: t.infoArticle, destination: t.destination.name })
    .from(t.infoArticle)
    .leftJoin(t.destination, eq(t.destination.id, t.infoArticle.destinationId))
    .where(
      and(
        eq(t.infoArticle.published, true),
        input.category ? eq(t.infoArticle.category, input.category) : undefined,
        input.destinationId ? eq(t.infoArticle.destinationId, input.destinationId) : undefined,
        like ? or(ilike(t.infoArticle.title, like), ilike(t.infoArticle.body, like)) : undefined,
      ),
    )
    .orderBy(asc(t.infoArticle.category), asc(t.infoArticle.title))
    .limit(200);
  return rows.map(({ a, destination }) => ({ id: a.id, category: a.category, destinationId: a.destinationId, destinationName: destination, title: a.title, body: a.body }));
}

export type DestinationEntry = { id: number; name: string; region: string | null; hotels: number; activities: number; articles: number };

export async function destinationDirectory(input: { q?: string } = {}, db: DbOrTx = getDb()): Promise<DestinationEntry[]> {
  const like = input.q ? `%${input.q.replace(/[%_\\]/g, (c) => `\\${c}`)}%` : null;
  const rows = await db
    .select({
      id: t.destination.id,
      name: t.destination.name,
      region: t.destination.region,
      hotels: sql<number>`(select count(*)::int from masterdata.property p where p.destination_id = masterdata.destination.id and p.active)`,
      activities: sql<number>`(select count(*)::int from masterdata.attraction a where a.destination_id = masterdata.destination.id and a.active)`,
      articles: sql<number>`(select count(*)::int from masterdata.info_article i where i.destination_id = masterdata.destination.id and i.published)`,
    })
    .from(t.destination)
    .where(and(eq(t.destination.active, true), like ? ilike(t.destination.name, like) : undefined))
    .orderBy(asc(t.destination.name))
    .limit(300);
  return rows;
}

export type HotelEntry = {
  id: number;
  name: string;
  destination: string;
  stars: number | null;
  address: string | null;
  phone: string | null;
  website: string | null;
  checkIn: string | null;
  checkOut: string | null;
  babyCot: string | null;
  extraBeds: string | null;
  notes: string | null;
};

export async function hotelDirectory(input: { q?: string; destinationId?: number } = {}, db: DbOrTx = getDb()): Promise<HotelEntry[]> {
  const like = input.q ? `%${input.q.replace(/[%_\\]/g, (c) => `\\${c}`)}%` : null;
  const rows = await db
    .select({ p: t.property, destination: t.destination.name })
    .from(t.property)
    .innerJoin(t.destination, eq(t.destination.id, t.property.destinationId))
    .where(and(eq(t.property.active, true), input.destinationId ? eq(t.property.destinationId, input.destinationId) : undefined, like ? or(ilike(t.property.name, like), ilike(t.destination.name, like)) : undefined))
    .orderBy(asc(t.destination.name), asc(t.property.name))
    .limit(300);
  return rows.map(({ p, destination }) => ({
    id: p.id,
    name: p.name,
    destination,
    stars: p.starRating,
    address: p.address,
    phone: p.phone,
    website: p.website,
    checkIn: p.checkInTime,
    checkOut: p.checkOutTime,
    babyCot: p.babyCot,
    extraBeds: p.extraBeds,
    notes: p.notes,
  }));
}

export type ActivityEntry = { id: number; name: string; destination: string; visitMinutes: number; safari: boolean; tukTuk: boolean };

export async function activityDirectory(input: { q?: string; destinationId?: number } = {}, db: DbOrTx = getDb()): Promise<ActivityEntry[]> {
  const like = input.q ? `%${input.q.replace(/[%_\\]/g, (c) => `\\${c}`)}%` : null;
  const rows = await db
    .select({ a: t.attraction, destination: t.destination.name })
    .from(t.attraction)
    .innerJoin(t.destination, eq(t.destination.id, t.attraction.destinationId))
    .where(and(eq(t.attraction.active, true), input.destinationId ? eq(t.attraction.destinationId, input.destinationId) : undefined, like ? or(ilike(t.attraction.name, like), ilike(t.destination.name, like)) : undefined))
    .orderBy(asc(t.destination.name), asc(t.attraction.name))
    .limit(300);
  return rows.map(({ a, destination }) => ({ id: a.id, name: a.name, destination, visitMinutes: a.visitMinutes, safari: a.isSafari, tukTuk: a.tukTuk }));
}

export type VehicleTypeEntry = { id: number; name: string; minCapacity: number; maxCapacity: number; nationalGuideCompulsory: boolean };

export async function transportDirectory(db: DbOrTx = getDb()): Promise<VehicleTypeEntry[]> {
  const rows = await db.select().from(t.vehicleType).orderBy(asc(t.vehicleType.sort), asc(t.vehicleType.name));
  return rows.map((v) => ({ id: v.id, name: v.name, minCapacity: v.minCapacity, maxCapacity: v.maxCapacity, nationalGuideCompulsory: v.guideRule === "NATIONAL_COMPULSORY" }));
}

export type GuideEntry = { id: number; name: string; type: string; town: string | null; languages: string[] };

export async function guideDirectory(input: { q?: string } = {}, db: DbOrTx = getDb()): Promise<GuideEntry[]> {
  const like = input.q ? `%${input.q.replace(/[%_\\]/g, (c) => `\\${c}`)}%` : null;
  const guides = await db
    .select()
    .from(t.guide)
    .where(and(eq(t.guide.active, true), like ? or(ilike(t.guide.name, like), ilike(t.guide.town, like)) : undefined))
    .orderBy(asc(t.guide.name))
    .limit(300);
  if (!guides.length) return [];
  const langs = await db
    .select({ guideId: t.guideLanguage.guideId, name: t.language.name })
    .from(t.guideLanguage)
    .innerJoin(t.language, eq(t.language.id, t.guideLanguage.languageId))
    .where(inArray(t.guideLanguage.guideId, guides.map((g) => g.id)));
  return guides.map((g) => ({ id: g.id, name: g.name, type: g.guideType, town: g.town, languages: langs.filter((l) => l.guideId === g.id).map((l) => l.name).sort() }));
}
