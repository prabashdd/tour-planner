import { eq } from "drizzle-orm";
import { aiIsConfigured, draftJson } from "@/modules/ai/server";
import { hasPermission, PERMISSIONS, type SessionUser } from "@/modules/identity";
import type { ItineraryDay } from "@/modules/quotation";
import { getQuotation } from "@/modules/quotation/server";
import { DomainError } from "@/modules/shared";
import { audit, getDb } from "@/modules/shared/server";
import { issueDocuments, type DocumentSource } from "./documents";
import { blankWritten, buildItineraryPrompt, parseWritten, writerPrompt, writtenSchema, type PromptInput, type WrittenItinerary } from "./itinerary-prompt";
import { reservation, writtenItinerary } from "./schema";

/** The written itinerary of a confirmed booking (ADR 0017): drafted by ChatGPT or by hand, edited and issued by a Manager or Head Office. */

const EDITABLE = ["CONFIRMED", "IN_PROGRESS"];

const forbidden = () => new DomainError("forbidden", "You do not have permission to do that.");

async function load(actor: SessionUser, quotationId: number) {
  if (!hasPermission(actor, PERMISSIONS.BOOKING_OPERATIONS)) throw forbidden();
  const q = await getQuotation(actor, quotationId);
  if (!EDITABLE.includes(q.status)) throw new DomainError("state", "The itinerary is written once the booking is confirmed.");
  const [res] = await getDb().select({ id: reservation.id }).from(reservation).where(eq(reservation.quotationId, quotationId)).limit(1);
  if (!res) throw new DomainError("not_found", "This quotation has not been converted to a reservation.");
  return { q, reservationId: res.id };
}

function promptInput(q: Awaited<ReturnType<typeof getQuotation>>): PromptInput {
  const party = [`${q.plan.adults} adult${q.plan.adults === 1 ? "" : "s"}`, q.plan.kidAges.length ? `${q.plan.kidAges.length} child${q.plan.kidAges.length === 1 ? "" : "ren"}` : "", q.plan.infants ? `${q.plan.infants} infant${q.plan.infants === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ");
  return { reference: q.reference, party, days: q.priced.itinerary, hotels: q.priced.stays.map((s) => ({ destination: s.destination, property: s.property, checkIn: s.checkIn, checkOut: s.checkOut })) };
}

/** The prompt to paste into ChatGPT. Nothing about the guests goes in it. */
export async function getItineraryPrompt(actor: SessionUser, quotationId: number): Promise<string> {
  const { q } = await load(actor, quotationId);
  return buildItineraryPrompt(promptInput(q));
}

export type WrittenState = {
  reference: string;
  days: Pick<ItineraryDay, "dayNumber" | "date" | "title" | "location" | "timeline">[];
  draft: WrittenItinerary | null;
  draftSource: "AI" | "PASTED" | "PLAIN" | null;
  draftAt: Date | null;
  issued: WrittenItinerary | null;
  issuedAt: Date | null;
  /** The draft on the page is exactly what the Itinerary PDF carries (nothing changed since the last save). */
  draftIsSaved: boolean;
  aiAvailable: boolean;
  prompt: string;
};

export async function getWrittenState(actor: SessionUser, quotationId: number): Promise<WrittenState> {
  const { q, reservationId } = await load(actor, quotationId);
  const [row] = await getDb().select().from(writtenItinerary).where(eq(writtenItinerary.reservationId, reservationId)).limit(1);
  const draft = row?.draft ? writtenSchema.safeParse(row.draft) : null;
  const issued = row?.issued ? writtenSchema.safeParse(row.issued) : null;
  return {
    reference: q.reference,
    days: q.priced.itinerary.map((d) => ({ dayNumber: d.dayNumber, date: d.date, title: d.title, location: d.location, timeline: d.timeline })),
    draft: draft?.success ? draft.data : null,
    draftSource: draft?.success ? ((row?.draftSource as WrittenState["draftSource"]) ?? null) : null,
    draftAt: draft?.success ? (row?.draftAt ?? null) : null,
    issued: issued?.success ? issued.data : null,
    issuedAt: issued?.success ? (row?.issuedAt ?? null) : null,
    draftIsSaved: Boolean(draft?.success && issued?.success && JSON.stringify(draft.data) === JSON.stringify(issued.data)),
    aiAvailable: await aiIsConfigured(),
    prompt: buildItineraryPrompt(promptInput(q)),
  };
}

async function storeDraft(actor: SessionUser, reservationId: number, quotationId: number, content: WrittenItinerary, source: "AI" | "PASTED" | "PLAIN" | "EDITED") {
  const values = { draft: content, draftBy: actor.id, draftAt: new Date(), ...(source === "EDITED" ? {} : { draftSource: source }) };
  await getDb().transaction(async (tx) => {
    await tx.insert(writtenItinerary).values({ reservationId, draftSource: source === "EDITED" ? "PLAIN" : source, ...values }).onConflictDoUpdate({ target: writtenItinerary.reservationId, set: values });
    await audit(tx, { actor: actor.id, action: `itinerary.draft_${source.toLowerCase()}`, subjectType: "quotation", subjectId: String(quotationId) });
  });
}

/** Start a draft: ChatGPT through the API, a reply pasted from ChatGPT, or the plain plan's day titles to write by hand. Replaces any draft in progress. */
export async function createWrittenDraft(actor: SessionUser, quotationId: number, how: { kind: "AI" } | { kind: "PASTE"; reply: string } | { kind: "PLAIN" }): Promise<void> {
  const { q, reservationId } = await load(actor, quotationId);
  const dayNumbers = q.priced.itinerary.map((d) => d.dayNumber);
  if (how.kind === "PLAIN") {
    await storeDraft(actor, reservationId, quotationId, blankWritten(q.priced.itinerary), "PLAIN");
    return;
  }
  if (how.kind === "PASTE") {
    let content: WrittenItinerary;
    try {
      content = parseWritten(how.reply, dayNumbers);
    } catch (e) {
      throw new DomainError("invalid", e instanceof Error ? e.message : "That reply could not be read.", { reply: e instanceof Error ? e.message : "That reply could not be read." });
    }
    await storeDraft(actor, reservationId, quotationId, content, "PASTED");
    return;
  }
  const { system, user } = writerPrompt(promptInput(q));
  const reply = await draftJson({ system, user });
  let content: WrittenItinerary;
  try {
    content = parseWritten(reply, dayNumbers);
  } catch {
    throw new DomainError("ai_format", "OpenAI's answer was not in the expected form. Try again.");
  }
  await storeDraft(actor, reservationId, quotationId, content, "AI");
}

/** Save the Manager's edits to the draft. The days must be the booking's own days. */
export async function saveWrittenDraft(actor: SessionUser, quotationId: number, input: unknown): Promise<void> {
  const { q, reservationId } = await load(actor, quotationId);
  const parsed = writtenSchema.safeParse(input);
  if (!parsed.success) throw new DomainError("invalid", "Please check the texts: a heading is at most 120 characters, a day's story 1,500.");
  const numbers = q.priced.itinerary.map((d) => d.dayNumber);
  const byDay = new Map(parsed.data.days.map((d) => [d.dayNumber, d]));
  const clean: WrittenItinerary = {
    intro: parsed.data.intro.trim(),
    closing: parsed.data.closing.trim(),
    days: numbers.map((n) => ({ dayNumber: n, heading: (byDay.get(n)?.heading ?? "").trim(), summary: (byDay.get(n)?.summary ?? "").trim() })),
  };
  await storeDraft(actor, reservationId, quotationId, clean, "EDITED");
}

export async function discardWrittenDraft(actor: SessionUser, quotationId: number): Promise<void> {
  const { reservationId } = await load(actor, quotationId);
  await getDb().transaction(async (tx) => {
    await tx.update(writtenItinerary).set({ draft: null, draftSource: null, draftBy: null, draftAt: null }).where(eq(writtenItinerary.reservationId, reservationId));
    await audit(tx, { actor: actor.id, action: "itinerary.draft_discarded", subjectType: "quotation", subjectId: String(quotationId) });
  });
}

/**
 * Make the draft the booking's written itinerary and a new version of the Itinerary document with it (the earlier version stays on file, FR-12.6). The client link
 * shows it from then on, and later re-issues of the documents carry it. The draft stays, so it can be edited and saved again (ADR 0075).
 */
export async function issueWrittenItinerary(actor: SessionUser, quotationId: number, note = "Written itinerary"): Promise<void> {
  const { q, reservationId } = await load(actor, quotationId);
  if (!q.plan.startDate || !q.plan.endDate) throw new DomainError("state", "The booking has no travel dates.");
  const source: DocumentSource = { reference: q.reference, plan: q.plan, priced: q.priced, startDate: q.plan.startDate, endDate: q.plan.endDate, flights: q.flights };
  await getDb().transaction(async (tx) => {
    const [row] = await tx.select().from(writtenItinerary).where(eq(writtenItinerary.reservationId, reservationId)).limit(1).for("update");
    const draft = row?.draft ? writtenSchema.safeParse(row.draft) : null;
    if (!draft?.success) throw new DomainError("state", "There is no draft to issue.");
    if (!draft.data.intro && !draft.data.days.some((d) => d.heading || d.summary)) throw new DomainError("invalid", "The draft is empty. Write something or draft it with ChatGPT first.");
    await tx.update(writtenItinerary).set({ issued: draft.data, issuedBy: actor.id, issuedAt: new Date() }).where(eq(writtenItinerary.reservationId, reservationId));
    await issueDocuments(tx, { reservationId, source, actorId: actor.id, note, only: (s) => s.kind === "ITINERARY" });
    await audit(tx, { actor: actor.id, action: "itinerary.issued", subjectType: "quotation", subjectId: String(quotationId) });
  });
}
