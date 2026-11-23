/**
 * Pictures Head Office uploads for destinations, attractions, vehicle types and vehicles (ADR 0024). Each is a resized JPEG kept in file storage (Vercel Blob,
 * or a folder on disk in local development; ADR 0025): the database keeps only its key and size. They are shown in the Agent's gallery when Google's photos
 * are off or have nothing for the place, and to the client on the link and in the Itinerary PDF. Google's own pictures are never stored (ADR 0008).
 */
import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import sharp from "sharp";
import { DomainError } from "@/modules/shared";
import { deleteFiles, getDb, getFile, putFile, storageReady, type DbOrTx } from "@/modules/shared/server";
import { logChange, notFound } from "./manage-common";
import { IMAGE_SUBJECTS, type ImageSubject } from "./schema";
import * as t from "./schema";

/** What one picture may weigh when it is sent, and how many one subject may have. */
export const IMAGE_MAX_BYTES = 4 * 1024 * 1024;
export const IMAGES_PER_SUBJECT = 6;
const FULL_PX = 1400;
const THUMB_PX = 360;

export { IMAGE_SUBJECTS };
export type { ImageSubject };
export type ImageView = { id: number; caption: string; width: number; height: number };

export const isImageSubject = (value: unknown): value is ImageSubject => typeof value === "string" && (IMAGE_SUBJECTS as readonly string[]).includes(value);

const LABEL: Record<ImageSubject, string> = { destination: "destination", attraction: "attraction", vehicle_type: "vehicle type", vehicle: "vehicle" };

export async function listImages(subject: ImageSubject, subjectId: number, db: DbOrTx = getDb()): Promise<ImageView[]> {
  return db
    .select({ id: t.image.id, caption: t.image.caption, width: t.image.width, height: t.image.height })
    .from(t.image)
    .where(and(eq(t.image.subject, subject), eq(t.image.subjectId, subjectId)))
    .orderBy(asc(t.image.sort), asc(t.image.id));
}

/** One picture's bytes, read from file storage. */
export async function imageBytes(imageId: number, size: "thumb" | "full", db: DbOrTx = getDb()): Promise<Buffer | null> {
  const [row] = await db.select({ fileKey: t.image.fileKey, thumbKey: t.image.thumbKey }).from(t.image).where(eq(t.image.id, imageId)).limit(1);
  if (!row) return null;
  return getFile(size === "thumb" ? row.thumbKey : row.fileKey);
}

async function subjectExists(tx: DbOrTx, subject: ImageSubject, id: number): Promise<boolean> {
  const table = { destination: t.destination, attraction: t.attraction, vehicle_type: t.vehicleType, vehicle: t.vehicle }[subject];
  const [row] = await tx.select({ id: table.id }).from(table).where(eq(table.id, id)).limit(1);
  return !!row;
}

/**
 * Save a picture: it must be a JPEG, PNG or WebP, is turned upright, scaled down and re-encoded as a JPEG (which also drops its camera and location data),
 * and kept with a small copy for the screen.
 */
export async function addImage(actor: string, subject: ImageSubject, subjectId: number, file: Uint8Array, caption: string): Promise<{ id: number }> {
  if (file.byteLength === 0) throw new DomainError("invalid", "Choose a picture to add.", { photo: "Choose a picture" });
  if (file.byteLength > IMAGE_MAX_BYTES) throw new DomainError("invalid", "That picture is too large. Use one under 4 MB.", { photo: "Under 4 MB" });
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
  if (!storageReady()) throw new DomainError("storage_not_configured", "File storage is not set up for this environment: add the Vercel Blob token (BLOB_READ_WRITE_TOKEN).");
  const stem = `images/${subject.replace("_", "-")}/${subjectId}/${randomUUID()}`;
  const fileKey = `${stem}.jpg`;
  const thumbKey = `${stem}-thumb.jpg`;
  await putFile(fileKey, full.data, "image/jpeg");
  await putFile(thumbKey, thumb, "image/jpeg");
  try {
    return await getDb().transaction(async (tx) => {
      // one upload at a time per subject, so the limit holds
      await tx.execute(sql`select pg_advisory_xact_lock(${subject === "destination" ? 1 : subject === "attraction" ? 2 : subject === "vehicle_type" ? 3 : 4}, ${subjectId})`);
      if (!(await subjectExists(tx, subject, subjectId))) throw notFound(LABEL[subject]);
      const [counts] = await tx
        .select({ n: sql<number>`count(*)::int`, top: sql<number>`coalesce(max(${t.image.sort}), 0)::int` })
        .from(t.image)
        .where(and(eq(t.image.subject, subject), eq(t.image.subjectId, subjectId)));
      if ((counts?.n ?? 0) >= IMAGES_PER_SUBJECT) throw new DomainError("invalid", `Up to ${IMAGES_PER_SUBJECT} pictures can be kept. Remove one first.`, { photo: "Too many pictures" });
      const [row] = await tx
        .insert(t.image)
        .values({ subject, subjectId, sort: (counts?.top ?? 0) + 1, caption: note, width: full.info.width, height: full.info.height, fileKey, thumbKey, createdBy: actor })
        .returning({ id: t.image.id });
      await logChange(tx, actor, "image", "created", row!.id, { subject, subjectId });
      return { id: row!.id };
    });
  } catch (error) {
    await deleteFiles([fileKey, thumbKey]).catch(() => undefined); // nothing was kept, so neither are the files
    throw error;
  }
}

export async function removeImage(actor: string, imageId: number): Promise<{ subject: ImageSubject; subjectId: number }> {
  const gone = await getDb().transaction(async (tx) => {
    const [row] = await tx.delete(t.image).where(eq(t.image.id, imageId)).returning({ subject: t.image.subject, subjectId: t.image.subjectId, fileKey: t.image.fileKey, thumbKey: t.image.thumbKey });
    if (!row) throw notFound("picture");
    await logChange(tx, actor, "image", "deleted", imageId, { subject: row.subject, subjectId: row.subjectId });
    return row;
  });
  await deleteFiles([gone.fileKey, gone.thumbKey]).catch(() => undefined); // a file that cannot be removed now is only wasted space
  return { subject: gone.subject as ImageSubject, subjectId: gone.subjectId };
}

/**
 * Which of these subjects have a picture to show. A vehicle with none of its own shows its type's, so a vehicle counts when its type has pictures too.
 */
export async function subjectsWithImages(subject: ImageSubject, ids: readonly number[], db: DbOrTx = getDb()): Promise<Set<number>> {
  const wanted = [...new Set(ids)];
  if (wanted.length === 0) return new Set();
  const own = await db.selectDistinct({ id: t.image.subjectId }).from(t.image).where(and(eq(t.image.subject, subject), inArray(t.image.subjectId, wanted)));
  const have = new Set(own.map((r) => r.id));
  if (subject === "vehicle") {
    const viaType = await db
      .select({ id: t.vehicle.id })
      .from(t.vehicle)
      .where(and(inArray(t.vehicle.id, wanted), sql`exists (select 1 from masterdata.image i where i.subject = 'vehicle_type' and i.subject_id = ${t.vehicle.typeId})`));
    for (const r of viaType) have.add(r.id);
  }
  return have;
}

export type PictureRef = { imageId: number; caption: string };

/**
 * The first uploaded picture of each of these subjects (for the Itinerary PDF and the client link, ADR 0025). A vehicle with none of its own gets its type's.
 * Subjects with no picture are left out.
 */
export async function pictureRefs(subject: ImageSubject, ids: readonly number[], db: DbOrTx = getDb()): Promise<Map<number, PictureRef>> {
  const wanted = [...new Set(ids)];
  const out = new Map<number, PictureRef>();
  if (wanted.length === 0) return out;
  const rows = await db
    .select({ subjectId: t.image.subjectId, imageId: t.image.id, caption: t.image.caption })
    .from(t.image)
    .where(and(eq(t.image.subject, subject), inArray(t.image.subjectId, wanted)))
    .orderBy(asc(t.image.subjectId), asc(t.image.sort), asc(t.image.id));
  for (const r of rows) if (!out.has(r.subjectId)) out.set(r.subjectId, { imageId: r.imageId, caption: r.caption });
  if (subject === "vehicle") {
    const missing = wanted.filter((id) => !out.has(id));
    if (missing.length) {
      const types = await db.select({ id: t.vehicle.id, typeId: t.vehicle.typeId }).from(t.vehicle).where(inArray(t.vehicle.id, missing));
      const viaType = await pictureRefs("vehicle_type", types.map((v) => v.typeId), db);
      for (const v of types) {
        const ref = viaType.get(v.typeId);
        if (ref) out.set(v.id, ref);
      }
    }
  }
  return out;
}

export type UploadedGallery = { place: string; photos: { name: string; widthPx: number; heightPx: number; author: null }[] };

/** The reference the gallery uses for an uploaded picture (handed back to the image route). */
export const uploadedName = (imageId: number) => `upload:${imageId}`;
export const UPLOADED_NAME = /^upload:(\d{1,9})$/;

/** The uploaded pictures of a subject, in the shape of the Google gallery. A vehicle with none of its own gets its type's. */
export async function uploadedGallery(subject: ImageSubject, subjectId: number, db: DbOrTx = getDb()): Promise<UploadedGallery | null> {
  let useSubject = subject;
  let useId = subjectId;
  let place = "";
  if (subject === "vehicle") {
    const [v] = await db.select({ registration: t.vehicle.registrationNo, typeId: t.vehicle.typeId, type: t.vehicleType.name }).from(t.vehicle).innerJoin(t.vehicleType, eq(t.vehicleType.id, t.vehicle.typeId)).where(eq(t.vehicle.id, subjectId)).limit(1);
    if (!v) return null;
    place = v.registration;
    if ((await listImages("vehicle", subjectId, db)).length === 0) {
      useSubject = "vehicle_type";
      useId = v.typeId;
      place = v.type;
    }
  } else {
    const table = { destination: t.destination, attraction: t.attraction, vehicle_type: t.vehicleType }[subject];
    const [row] = await db.select({ name: table.name }).from(table).where(eq(table.id, subjectId)).limit(1);
    if (!row) return null;
    place = row.name;
  }
  const images = await listImages(useSubject, useId, db);
  if (!images.length) return null;
  return { place, photos: images.map((i) => ({ name: uploadedName(i.id), widthPx: i.width, heightPx: i.height, author: null })) };
}
