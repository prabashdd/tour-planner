/**
 * Head Office's own photos of a hotel (ADR 0018). They are kept in the database as resized JPEGs so the Itinerary PDF can carry them;
 * Google's pictures are never stored (ADR 0008). Reading what goes into a document is `documentPhotos`; the rest is for the hotel screen.
 */
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import sharp from "sharp";
import { DomainError } from "@/modules/shared";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import { logChange, notFound } from "./manage-common";
import * as t from "./schema";

/** What one picture may weigh when it is sent, and how many a hotel may have (the PDF carries the first few). */
export const PHOTO_MAX_BYTES = 4 * 1024 * 1024;
export const PHOTOS_PER_HOTEL = 6;
const FULL_PX = 1400;
const THUMB_PX = 360;

export type PhotoView = { id: number; caption: string; width: number; height: number };

export async function listPropertyPhotos(propertyId: number, db: DbOrTx = getDb()): Promise<PhotoView[]> {
  return db
    .select({ id: t.propertyPhoto.id, caption: t.propertyPhoto.caption, width: t.propertyPhoto.width, height: t.propertyPhoto.height })
    .from(t.propertyPhoto)
    .where(eq(t.propertyPhoto.propertyId, propertyId))
    .orderBy(asc(t.propertyPhoto.sort), asc(t.propertyPhoto.id));
}

/** One picture's bytes, for the hotel screen. */
export async function propertyPhotoImage(propertyId: number, photoId: number, size: "thumb" | "full"): Promise<Buffer | null> {
  const [row] = await getDb()
    .select({ bytes: t.propertyPhoto.bytes, thumb: t.propertyPhoto.thumb })
    .from(t.propertyPhoto)
    .where(and(eq(t.propertyPhoto.id, photoId), eq(t.propertyPhoto.propertyId, propertyId)))
    .limit(1);
  return row ? (size === "thumb" ? row.thumb : row.bytes) : null;
}

/**
 * Save a photo: it must be a JPEG, PNG or WebP picture, is turned upright, scaled down and re-encoded as a JPEG (which also drops its camera and
 * location data), and kept with a small copy for the screen.
 */
export async function addPropertyPhoto(actor: string, propertyId: number, file: Uint8Array, caption: string): Promise<{ id: number }> {
  if (file.byteLength === 0) throw new DomainError("invalid", "Choose a picture to add.", { photo: "Choose a picture" });
  if (file.byteLength > PHOTO_MAX_BYTES) throw new DomainError("invalid", "That picture is too large. Use one under 4 MB.", { photo: "Under 4 MB" });
  const note = caption.trim().slice(0, 120);
  let full: { data: Buffer; info: { width: number; height: number } };
  let thumb: Buffer;
  try {
    const source = sharp(file, { failOn: "error", limitInputPixels: 80_000_000 });
    const meta = await source.metadata();
    if (!meta.format || !["jpeg", "png", "webp"].includes(meta.format)) throw new Error("format");
    full = await source.clone().rotate().resize({ width: FULL_PX, height: FULL_PX, fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 80, mozjpeg: true }).toBuffer({ resolveWithObject: true });
    thumb = await sharp(full.data).resize({ width: THUMB_PX, withoutEnlargement: true }).jpeg({ quality: 70 }).toBuffer();
  } catch {
    throw new DomainError("invalid", "That file is not a picture we can use. Add a JPEG, PNG or WebP photo.", { photo: "A JPEG, PNG or WebP photo" });
  }
  return getDb().transaction(async (tx) => {
    const [p] = await tx.select({ id: t.property.id }).from(t.property).where(eq(t.property.id, propertyId)).limit(1).for("update");
    if (!p) throw notFound("hotel");
    const [counts] = await tx
      .select({ n: sql<number>`count(*)::int`, top: sql<number>`coalesce(max(${t.propertyPhoto.sort}), 0)::int` })
      .from(t.propertyPhoto)
      .where(eq(t.propertyPhoto.propertyId, propertyId));
    const n = counts?.n ?? 0;
    const top = counts?.top ?? 0;
    if (n >= PHOTOS_PER_HOTEL) throw new DomainError("invalid", `A hotel keeps up to ${PHOTOS_PER_HOTEL} photos. Remove one first.`, { photo: "Too many photos" });
    const [row] = await tx
      .insert(t.propertyPhoto)
      .values({ propertyId, sort: top + 1, caption: note, width: full.info.width, height: full.info.height, bytes: full.data, thumb, createdBy: actor })
      .returning({ id: t.propertyPhoto.id });
    await logChange(tx, actor, "property_photo", "created", row!.id, { propertyId });
    return { id: row!.id };
  });
}

export async function removePropertyPhoto(actor: string, propertyId: number, photoId: number): Promise<void> {
  await getDb().transaction(async (tx) => {
    const gone = await tx.delete(t.propertyPhoto).where(and(eq(t.propertyPhoto.id, photoId), eq(t.propertyPhoto.propertyId, propertyId))).returning({ id: t.propertyPhoto.id });
    if (!gone.length) throw notFound("photo");
    await logChange(tx, actor, "property_photo", "deleted", photoId, { propertyId });
  });
}

/** Photos for the documents: the first few of each hotel, as the JPEG bytes. */
export async function documentPhotos(propertyIds: readonly number[], perHotel = 2, db: DbOrTx = getDb()): Promise<Map<number, { data: Buffer; caption: string }[]>> {
  const ids = [...new Set(propertyIds)];
  const out = new Map<number, { data: Buffer; caption: string }[]>();
  if (ids.length === 0) return out;
  const rows = await db
    .select({ propertyId: t.propertyPhoto.propertyId, bytes: t.propertyPhoto.bytes, caption: t.propertyPhoto.caption })
    .from(t.propertyPhoto)
    .where(inArray(t.propertyPhoto.propertyId, ids))
    .orderBy(asc(t.propertyPhoto.propertyId), asc(t.propertyPhoto.sort), asc(t.propertyPhoto.id));
  for (const r of rows) {
    const list = out.get(r.propertyId) ?? [];
    if (list.length < perHotel) out.set(r.propertyId, [...list, { data: r.bytes, caption: r.caption }]);
  }
  return out;
}
