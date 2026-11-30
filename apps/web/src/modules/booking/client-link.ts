import { randomBytes } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { consumeRateLimit } from "@/modules/identity/server";
import { hasPermission, PERMISSIONS, type SessionUser } from "@/modules/identity";
import { imageBytes } from "@/modules/masterdata/server";
import { getItineraryForClient, type ClientItinerary } from "@/modules/quotation/server";
import { pictureIds, tripPictures, type TripPictures } from "./pictures";
import type { WrittenItinerary } from "./itinerary-prompt";
import { issuedWrittenForQuotation } from "./written-store";
import { AGENT_SHARE_STATUSES } from "@/modules/quotation";
import { getQuotation } from "@/modules/quotation/server";
import { DomainError } from "@/modules/shared";
import { audit, getDb } from "@/modules/shared/server";
import { clientLink } from "./schema";

const SHARE_STATUSES = ["FINALIZED", "AGENT_CONFIRMED", "CONVERTED", "CONFIRMED", "IN_PROGRESS", "COMPLETED"];
const TOKEN = /^[A-Za-z0-9_-]{32}$/;

export type ClientLinkView = { id: number; token: string; createdAt: Date; lastViewedAt: Date | null; views: number };

const forbidden = () => new DomainError("forbidden", "You do not have permission to do that.");

/** The Agent who owns the quotation shares its itinerary, and so do the Manager and Head Office who run the booking (ADR 0027). */
const maySharePeople = (actor: SessionUser, q: { agentId: string }) => (hasPermission(actor, PERMISSIONS.BOOKING_MANAGE) && q.agentId === actor.id) || hasPermission(actor, PERMISSIONS.BOOKING_OPERATIONS);

async function assertMayShare(actor: SessionUser, quotationId: number) {
  const q = await getQuotation(actor, quotationId); // "not found" for anyone who may not see it
  if (!maySharePeople(actor, q)) throw forbidden();
  // ADR 0073: an Agent shares the itinerary only once the Manager has confirmed the tour
  if (actor.role === "AGENT" && !AGENT_SHARE_STATUSES.includes(q.status)) throw new DomainError("state", "You can share the itinerary once your Manager has confirmed the tour.");
  if (!SHARE_STATUSES.includes(q.status)) throw new DomainError("state", "The itinerary can be shared once the quotation is Finalized.");
  return q;
}

/** The links that currently work for a quotation (newest first). Only people who may share it see them. */
export async function listClientLinks(actor: SessionUser, quotationId: number): Promise<ClientLinkView[]> {
  const q = await getQuotation(actor, quotationId);
  if (!maySharePeople(actor, q)) return [];
  if (actor.role === "AGENT" && !AGENT_SHARE_STATUSES.includes(q.status)) return [];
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

export type SharedView = { ok: true; itinerary: ClientItinerary; /** The written itinerary issued for this booking (ADR 0017), shown only once the booking is confirmed. */ written: WrittenItinerary | null; /** The pictures Head Office uploaded for the trip's places and vehicle (ADR 0025), shown with the days. */ pictures: TripPictures } | { ok: false; reason: "invalid" | "limited" };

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
  const confirmed = !["FINALIZED", "AGENT_CONFIRMED", "CONVERTED"].includes(itinerary.status);
  const [written, pictures] = await Promise.all([confirmed ? issuedWrittenForQuotation(link.quotationId, db) : null, tripPictures(itinerary.days, itinerary.pictureSubjects, null, db).catch((): TripPictures => ({ days: {}, vehicle: null }))]);
  return { ok: true, itinerary, written, pictures };
}

/**
 * One uploaded picture of the trip, for the client link. Only a picture that this trip shows can be asked for (so a link cannot be used to read any other
 * picture), and a switched-off link answers like an unknown one. `size` thumb is the small copy.
 */
export async function clientPicture(token: string, who: string, imageId: number, size: "thumb" | "full"): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  if (!(await consumeRateLimit(`client-picture:${who}`, 240, 60))) return null;
  if (!TOKEN.test(token) || !Number.isInteger(imageId) || imageId < 1) return null;
  const db = getDb();
  const [link] = await db.select().from(clientLink).where(and(eq(clientLink.token, token), isNull(clientLink.revokedAt))).limit(1);
  if (!link) return null;
  const itinerary = await getItineraryForClient(link.quotationId);
  if (!itinerary) return null;
  if (!pictureIds(await tripPictures(itinerary.days, itinerary.pictureSubjects, null, db)).has(imageId)) return null;
  const bytes = await imageBytes(imageId, size, db);
  return bytes ? { bytes: new Uint8Array(bytes), contentType: "image/jpeg" } : null;
}
