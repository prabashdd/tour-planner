import { randomBytes } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { consumeRateLimit } from "@/modules/identity/server";
import { hasPermission, PERMISSIONS, type SessionUser } from "@/modules/identity";
import { activePlacesConfig, fetchPlacePhoto, listPropertyPhotos, placePhotos, propertyPhotoImage } from "@/modules/masterdata/server";
import { getItineraryForClient, type ClientItinerary } from "@/modules/quotation/server";
import type { WrittenItinerary } from "./itinerary-prompt";
import { issuedWrittenForQuotation } from "./written-store";
import { getQuotation } from "@/modules/quotation/server";
import { DomainError } from "@/modules/shared";
import { audit, getDb } from "@/modules/shared/server";
import { clientLink } from "./schema";

const SHARE_STATUSES = ["FINALIZED", "CONVERTED", "CONFIRMED", "IN_PROGRESS", "COMPLETED"];
const TOKEN = /^[A-Za-z0-9_-]{32}$/;

export type ClientLinkView = { id: number; token: string; createdAt: Date; lastViewedAt: Date | null; views: number };

const forbidden = () => new DomainError("forbidden", "You do not have permission to do that.");

/** The Agent who owns the quotation (or Head Office) shares its itinerary: the same people who may convert it. */
async function assertMayShare(actor: SessionUser, quotationId: number) {
  const q = await getQuotation(actor, quotationId); // "not found" for anyone who may not see it
  if (!hasPermission(actor, PERMISSIONS.BOOKING_MANAGE) || !(q.agentId === actor.id || actor.role === "ADMIN")) throw forbidden();
  if (!SHARE_STATUSES.includes(q.status)) throw new DomainError("state", "The itinerary can be shared once the quotation is Finalized.");
  return q;
}

/** The links that currently work for a quotation (newest first). Only people who may share it see them. */
export async function listClientLinks(actor: SessionUser, quotationId: number): Promise<ClientLinkView[]> {
  const q = await getQuotation(actor, quotationId);
  if (!hasPermission(actor, PERMISSIONS.BOOKING_MANAGE) || !(q.agentId === actor.id || actor.role === "ADMIN")) return [];
  const rows = await getDb().select().from(clientLink).where(and(eq(clientLink.quotationId, quotationId), isNull(clientLink.revokedAt))).orderBy(desc(clientLink.createdAt));
  return rows.map((r) => ({ id: r.id, token: r.token, createdAt: r.createdAt, lastViewedAt: r.lastViewedAt, views: r.views }));
}

/** FR-14.1: make a link the client can open without logging in. The token is 192 random bits; anyone holding it can read the itinerary, so it can be revoked. */
export async function createClientLink(actor: SessionUser, quotationId: number): Promise<ClientLinkView> {
  await assertMayShare(actor, quotationId);
  const token = randomBytes(24).toString("base64url");
  const [row] = await getDb().insert(clientLink).values({ quotationId, token, createdBy: actor.id }).returning();
  await audit(getDb(), { actor: actor.id, action: "client_link.created", subjectType: "quotation", subjectId: String(quotationId), detail: { linkId: row!.id } });
  return { id: row!.id, token, createdAt: row!.createdAt, lastViewedAt: null, views: 0 };
}

export async function revokeClientLink(actor: SessionUser, quotationId: number, linkId: number): Promise<void> {
  await assertMayShare(actor, quotationId).catch(async (error) => {
    // a cancelled quotation's links can still be switched off
    if (error instanceof DomainError && error.code === "state") await getQuotation(actor, quotationId);
    else throw error;
  });
  const [row] = await getDb()
    .update(clientLink)
    .set({ revokedAt: new Date() })
    .where(and(eq(clientLink.id, linkId), eq(clientLink.quotationId, quotationId), isNull(clientLink.revokedAt)))
    .returning({ id: clientLink.id });
  if (!row) throw new DomainError("not_found", "That link no longer exists.");
  await audit(getDb(), { actor: actor.id, action: "client_link.revoked", subjectType: "quotation", subjectId: String(quotationId), detail: { linkId } });
}

/** Photos of a hotel for the client link: Head Office's own when there are any, otherwise Google's, looked up live and never saved (ADR 0008, ADR 0018). */
export type HotelPhotos = { propertyId: number; source: "OWN" | "GOOGLE"; /** Google asks that the photographer is credited. */ photos: { author: string | null }[] };

export type SharedView = { ok: true; itinerary: ClientItinerary; /** The written itinerary issued for this booking (ADR 0017), shown only once the booking is confirmed. */ written: WrittenItinerary | null; photos: HotelPhotos[] } | { ok: false; reason: "invalid" | "limited" };

const PHOTOS_SHOWN = 3;

/** The photos to show for these hotels. A slow or missing Google just means no photos for that hotel. */
async function photosFor(propertyIds: readonly number[]): Promise<HotelPhotos[]> {
  const found = await Promise.all(
    [...new Set(propertyIds)].map(async (propertyId): Promise<HotelPhotos | null> => {
      try {
        const own = await listPropertyPhotos(propertyId);
        if (own.length) return { propertyId, source: "OWN", photos: own.slice(0, PHOTOS_SHOWN).map(() => ({ author: null })) };
        const google = await placePhotos("property", propertyId);
        if (google?.photos.length) return { propertyId, source: "GOOGLE", photos: google.photos.slice(0, PHOTOS_SHOWN).map((p) => ({ author: p.author })) };
      } catch {
        // photos are a nicety: never stop the itinerary showing
      }
      return null;
    }),
  );
  return found.filter((f): f is HotelPhotos => f !== null);
}

/**
 * What the client sees at their link. `who` is the caller's address, for a limit on guesses (60 a minute): a token is 192 random bits, so guessing one is
 * hopeless, and the limit only keeps a script from hammering the page. A revoked, unknown or malformed token and a quotation that is no longer on offer all
 * answer the same, so the page reveals nothing about which.
 */
export async function viewSharedItinerary(token: string, who: string): Promise<SharedView> {
  if (!(await consumeRateLimit(`client-link:${who}`, 60, 60))) return { ok: false, reason: "limited" };
  if (!TOKEN.test(token)) return { ok: false, reason: "invalid" };
  const db = getDb();
  const [link] = await db.select().from(clientLink).where(and(eq(clientLink.token, token), isNull(clientLink.revokedAt))).limit(1);
  if (!link) return { ok: false, reason: "invalid" };
  const itinerary = await getItineraryForClient(link.quotationId);
  if (!itinerary) return { ok: false, reason: "invalid" };
  await db.update(clientLink).set({ views: sql`${clientLink.views} + 1`, lastViewedAt: new Date() }).where(eq(clientLink.id, link.id));
  const confirmed = !["FINALIZED", "CONVERTED"].includes(itinerary.status);
  const [written, photos] = await Promise.all([confirmed ? issuedWrittenForQuotation(link.quotationId, db) : null, photosFor(itinerary.hotels.flatMap((h) => (h.propertyId ? [h.propertyId] : [])))]);
  return { ok: true, itinerary, written, photos };
}

/**
 * One photo of one of the booking's hotels, for the client link: the hotel's own picture, or one passed straight through from Google (never saved).
 * Only a hotel that is on the booking can be asked for, and a switched-off link answers like an unknown one.
 */
export async function clientHotelPhoto(token: string, who: string, propertyId: number, index: number): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  if (!(await consumeRateLimit(`client-photo:${who}`, 240, 60))) return null;
  if (!TOKEN.test(token) || !Number.isInteger(propertyId) || !Number.isInteger(index) || index < 0 || index >= PHOTOS_SHOWN) return null;
  const [link] = await getDb().select().from(clientLink).where(and(eq(clientLink.token, token), isNull(clientLink.revokedAt))).limit(1);
  if (!link) return null;
  const itinerary = await getItineraryForClient(link.quotationId);
  if (!itinerary?.hotels.some((h) => h.propertyId === propertyId)) return null;
  const own = await listPropertyPhotos(propertyId);
  if (own.length) {
    const photo = own[index];
    const bytes = photo ? await propertyPhotoImage(propertyId, photo.id, "full") : null;
    return bytes ? { bytes: new Uint8Array(bytes), contentType: "image/jpeg" } : null;
  }
  const [google, config] = await Promise.all([placePhotos("property", propertyId), activePlacesConfig()]);
  const ref = google?.photos[index];
  if (!ref || !config) return null;
  const photo = await fetchPlacePhoto(ref.name, 900, config);
  return photo ? { bytes: new Uint8Array(photo.bytes), contentType: photo.contentType } : null;
}
