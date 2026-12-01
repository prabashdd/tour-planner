/**
 * Quotations: create, save a draft at any step, submit / return / approve, finalize, cancel, copy, and the lists the
 * dashboard and queues need. Every function checks the acting user itself (access.ts) and runs in one transaction.
 */
import { and, asc, count, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { hasPermission, PERMISSIONS, type SessionUser } from "@/modules/identity";
import { companyDetailsFor, companyIdsOfUsers, companyNamesForQuotations, namesForQuotations } from "@/modules/identity/server";
import { agentCompanyMarkupFor } from "@/modules/masterdata/server";
import { getSetting } from "@/modules/settings/server";
import { DomainError } from "@/modules/shared";
import { audit, getDb, publishEvent, type DbOrTx, type Tx } from "@/modules/shared/server";
import { canAddMisc, canCancel, canEdit, canReview, canSeeSheet, canUseSheet, canView, forbidden, isOwner, notFound, visibilityFilter } from "./access";
import { entranceFeesOf, hotelBandsOf, type AgentView } from "./agent-view";
import type { ItineraryDay } from "./engine/itinerary";
import { occupancyRatesFor } from "./occupancy-rates";
import type { PricedQuotation } from "./engine/types";
import { loadFacts } from "./facts";
import { effectiveFlights, type FlightDetails } from "./flights";
import type { GuestDetails } from "./guests";
import { addDaysIso, emptyPlan, planSchema, tripNights, type Plan } from "./plan";
import { reviewDecision } from "./engine/rules";
import { buildQuotation, NO_ADDITIONS, type ManagerAdditions, type MiscRow } from "./pricing";
import { priceFromSheet, pricingSheet } from "./sheet-pricing";
import type { Sheet } from "./sheet";
import { quotation, quotationCounter, quotationEvent, quotationMiscCost, type QuotationStatus } from "./schema";
import { effectiveStatus, LEAVING_SOON_DAYS } from "./status";

type Row = typeof quotation.$inferSelect;

const todayIso = () => new Date().toISOString().slice(0, 10);

/** History entries whose comment can hold an amount (ADR 0073). */
const COST_EVENT_KINDS = new Set(["MISC_ADDED", "MISC_REMOVED", "TRANSPORT_COST_ADDED", "TRANSPORT_COST_REMOVED", "SHEET_ON", "SHEET_OFF", "PROMOTION"]);

// ---------------------------------------------------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------------------------------------------------

export type QuotationEvent = { id: number; at: Date; actorName: string; kind: string; comment: string | null };

export type QuotationView = {
  id: number;
  reference: string;
  status: QuotationStatus;
  /** The status people see: a Finalized quotation past its validity reads as Expired. */
  shownStatus: QuotationStatus;
  agentId: string;
  /** ADR 0068: the company chosen for it by the Manager or Head Office user who made it; null for an Agent's own. */
  agentCompanyId: string | null;
  agentName: string;
  /** The Agent's company, or for a quotation a Manager or Head Office user made, the company they chose for it (ADR 0068); null only for one made before that rule. */
  agentCompany: string | null;
  managerId: string | null;
  managerName: string | null;
  clientName: string;
  plan: Plan;
  /** The flights: entered when the Agent confirmed, else the plan's own (ADR 0035). `flightsEntered` is true once they were entered at confirmation or corrected. */
  flights: FlightDetails;
  flightsEntered: boolean;
  /** ADR 0059: the guest details the Agent gave when they confirmed that the client accepted; null before that. */
  guestDetails: GuestDetails | null;
  /** Fresh for a Draft or Submitted quotation (the running cost), the frozen snapshot once Finalized. */
  priced: PricedQuotation;
  itinerary: ItineraryDay[];
  frozen: boolean;
  /** False for a reader who may not see prices (Transport, ADR 0040): every amount in `priced` is then zero and the page leaves prices out. */
  seePrices: boolean;
  /** ADR 0073: for an Agent, what is shown in place of the price (the rates per person, the entrance fees, a band for each hotel); null for everyone else. */
  agentView: AgentView | null;
  /** What prices it: the Agent's plan, or the Manager's costing sheet (ADR 0007). */
  pricingBasis: "PLAN" | "SHEET";
  step: number;
  reviewRequired: boolean;
  reviewReason: string;
  lastComment: string | null;
  validUntil: string | null;
  validityDays: number;
  paymentTerms: string;
  misc: MiscRow[];
  /** Extra distance the Manager added, and the note with it. */
  extraKm: { km: number; note: string | null };
  events: QuotationEvent[];
  can: { sheet: boolean; seeSheet: boolean; edit: boolean; submit: boolean; setExtraKm: boolean; /** Driver costs, trip expenses and the extra touring distance on a day: the reviewer, or a Manager or Head Office on their own Draft; never the Agent (ADR 0026). */ transportExtras: boolean; finalize: boolean; review: boolean; addMisc: boolean; cancel: boolean; withdraw: boolean; duplicate: boolean; /** The owner's final confirmation that the client accepted, after the reviewer approved (ADR 0027). */ agentConfirm: boolean };
  createdAt: Date;
  updatedAt: Date;
  finalizedAt: Date | null;
};

export type QuotationListItem = {
  id: number;
  reference: string;
  status: QuotationStatus;
  clientName: string;
  tripType: string;
  startDate: string | null;
  endDate: string | null;
  nights: number | null;
  guests: number;
  totalCents: number | null;
  agentId: string;
  agentName: string;
  reviewRequired: boolean;
  /** A Draft the Manager sent back with comments. */
  returned: boolean;
  /** What prices it: the plan or the costing sheet. */
  basis: "PLAN" | "SHEET";
  updatedAt: Date;
  step: number;
};

// ---------------------------------------------------------------------------------------------------------------------
// Internals
// ---------------------------------------------------------------------------------------------------------------------

export async function lockRow(tx: Tx, id: number): Promise<Row> {
  const [row] = await tx.select().from(quotation).where(eq(quotation.id, id)).for("update").limit(1);
  if (!row) throw notFound();
  return row;
}

export async function loadAdditions(db: DbOrTx, quotationId: number): Promise<ManagerAdditions> {
  const rows = await db.select().from(quotationMiscCost).where(eq(quotationMiscCost.quotationId, quotationId)).orderBy(asc(quotationMiscCost.id));
  const [q] = await db.select({ km: quotation.managerExtraKm, note: quotation.managerExtraKmNote }).from(quotation).where(eq(quotation.id, quotationId)).limit(1);
  return {
    misc: toMisc(rows),
    extraKm: q?.km ? Number(q.km) : 0,
    extraKmNote: q?.note ?? null,
  };
}

function toMisc(rows: (typeof quotationMiscCost.$inferSelect)[]): MiscRow[] {
  return rows.map((r) => ({ id: r.id, kind: r.kind as MiscRow["kind"], label: r.label, quantity: Number(r.quantity), unitCents: r.unitCents, rateSource: r.rateSource as MiscRow["rateSource"], note: r.note }));
}

export async function recordEvent(tx: DbOrTx, quotationId: number, actorId: string, kind: string, comment: string | null = null, detail: unknown = null) {
  await tx.insert(quotationEvent).values({ quotationId, actorId, kind, comment, detail: detail ?? null });
}

/** Price a plan against current master data. Corrects the guide type where the vehicle makes a National Guide compulsory (FR-6.2). */
export async function priceAndCorrect(db: DbOrTx, plan: Plan, additions: ManagerAdditions, sheet: Sheet | null = null) {
  let current = plan;
  let facts = await loadFacts(current, db);
  if (facts.transport.guideForced && current.transport.guideType !== facts.transport.guideType) {
    current = { ...current, transport: { ...current.transport, guideType: facts.transport.guideType } };
    facts = await loadFacts(current, db);
  }
  const built = buildQuotation(current, facts, additions);
  // ADR 0073: the rate per person by room occupancy, kept with the price (the costing sheet has its own)
  if (!sheet) {
    const rates = await occupancyRatesFor(current, facts, built.priced, db);
    if (rates) built.priced.occupancyRates = rates;
  }
  // A costing sheet, where the Manager uses one, replaces the price; the plan still supplies the itinerary and the trip checks.
  // `planned` is always the plan's own price: the costing sheet reads the Agent's Step 6 places from it.
  if (sheet) return { plan: current, ...built, planned: built.priced, priced: priceFromSheet(built.priced, current, sheet, additions.extraKm), facts };
  return { plan: current, ...built, planned: built.priced, facts };
}

/**
 * ADR 0073: the markup of an Agent's quotation is the one a Manager or Head Office set for the Agent's company (Master data > Agent markup), else the default in
 * Settings; the Agent never sets it. Null for any other quotation (a Manager's or Head Office's own keeps the markup it was given).
 */
export async function agentMarkupFor(db: DbOrTx, row: Row): Promise<number | null> {
  if (row.agentCompanyId) return null;
  const companyId = (await companyIdsOfUsers([row.agentId])).get(row.agentId);
  if (!companyId) return null;
  return (await agentCompanyMarkupFor(companyId, db)) ?? Number(await getSetting("pricing.default_markup_percent", db));
}

/** Price a stored quotation: `priceAndCorrect`, with an Agent's markup taken from their company (ADR 0073). */
export async function priceRow(db: DbOrTx, row: Row, plan: Plan, additions: ManagerAdditions, sheet: Sheet | null = pricingSheet(row)) {
  const markup = await agentMarkupFor(db, row);
  return priceAndCorrect(db, markup === null ? plan : { ...plan, markupPercent: markup }, additions, sheet);
}

export function columnsFor(plan: Plan, priced: PricedQuotation) {
  return {
    clientName: plan.clientName.trim() || null,
    tripType: plan.tripType,
    nationality: plan.nationality,
    startDate: plan.startDate,
    endDate: plan.endDate,
    nights: tripNights(plan),
    adults: plan.adults,
    kids: plan.kidAges.length,
    infants: plan.infants,
    markupPercent: priced.markupPercent.toFixed(2),
    totalCents: priced.totalCents,
  };
}

async function nextReference(tx: Tx): Promise<string> {
  const year = new Date().getUTCFullYear();
  const [row] = await tx
    .insert(quotationCounter)
    .values({ year, last: 1 })
    .onConflictDoUpdate({ target: quotationCounter.year, set: { last: sql`${quotationCounter.last} + 1` } })
    .returning({ last: quotationCounter.last });
  return `QT-${year}-${String(row!.last).padStart(4, "0")}`;
}

function assertAgent(actor: SessionUser) {
  if (!hasPermission(actor, PERMISSIONS.QUOTATION_CREATE)) throw forbidden();
}

// ---------------------------------------------------------------------------------------------------------------------
// Create, save, read
// ---------------------------------------------------------------------------------------------------------------------

/**
 * ADR 0068: a Manager or Head Office user belongs to no Agent company, so when they start a quotation they choose the verified company it is for first. An
 * Agent's own quotation needs no choice: it is their company's. `copied` is for a copy of a quotation that has no company (one made before this rule).
 */
async function agentCompanyFor(actor: SessionUser, companyId: string | null | undefined, copied = false): Promise<string | null> {
  if (actor.role === "AGENT") return null;
  if (!companyId) {
    if (copied) return null;
    throw new DomainError("invalid", "Choose the Agent company this quotation is for.", { companyId: "Choose the Agent company" });
  }
  const found = (await companyDetailsFor([companyId])).get(companyId);
  if (!found || !found.verified) throw new DomainError("invalid", "Choose one of the Agent companies.", { companyId: "Choose one of the Agent companies" });
  return companyId;
}

/** FR-2.1: start a new plan. It is a Draft from the first moment, so nothing the Agent enters is ever lost. */
export async function createQuotation(actor: SessionUser, initial: Partial<Plan> = {}, options: { companyId?: string | null; copied?: boolean } = {}): Promise<{ id: number }> {
  assertAgent(actor);
  const agentCompanyId = await agentCompanyFor(actor, options.companyId, options.copied);
  return getDb().transaction(async (tx) => {
    // ADR 0073: the markup the Manager set for the company (an Agent's own, or the one a Manager or Head Office chose), else the default
    const companyId = actor.role === "AGENT" ? (await companyIdsOfUsers([actor.id])).get(actor.id) : agentCompanyId;
    const defaultMarkup = (await agentCompanyMarkupFor(companyId, tx)) ?? Number(await getSetting("pricing.default_markup_percent", tx));
    const plan = planSchema.parse({ ...emptyPlan(), markupPercent: defaultMarkup, ...initial });
    const reference = await nextReference(tx);
    const { priced } = await priceAndCorrect(tx, plan, NO_ADDITIONS);
    const [row] = await tx
      .insert(quotation)
      .values({ reference, agentId: actor.id, agentCompanyId, managerId: null, status: "DRAFT", reviewRequired: reviewDecision(actor.role).required, plan, priced, ...columnsFor(plan, priced) })
      .returning({ id: quotation.id });
    await recordEvent(tx, row!.id, actor.id, "CREATED");
    await audit(tx, { actor: actor.id, action: "quotation.created", subjectType: "quotation", subjectId: String(row!.id), detail: { reference } });
    return { id: row!.id };
  });
}

/**
 * Change a Draft's plan and save it with the price recalculated (FR-8.3, FR-8.4, FR-8.6). `step` is the furthest step reached.
 * The change function may throw a DomainError to refuse the change.
 */
export async function savePlan(actor: SessionUser, id: number, change: (plan: Plan, tx: Tx) => Plan | Promise<Plan>, options: { step?: number } = {}): Promise<void> {
  await getDb().transaction(async (tx) => {
    const row = await lockRow(tx, id);
    if (!canView(actor, row)) throw notFound();
    if (!canEdit(actor, row)) throw new DomainError("locked", row.status === "DRAFT" ? "Only the Agent who owns this quotation can change it." : "This quotation can no longer be changed.");
    const before = planSchema.parse(row.plan);
    const edited = planSchema.parse(await change(structuredClone(before), tx));
    const additions = await loadAdditions(tx, id);
    const { plan, priced } = await priceRow(tx, row, edited, additions);
    const review = reviewDecision(actor.role);
    await tx
      .update(quotation)
      .set({
        plan,
        priced,
        ...columnsFor(plan, priced),
        reviewRequired: review.required,
        step: Math.max(row.step, options.step ?? 1),
        updatedAt: new Date(),
        version: row.version + 1,
      })
      .where(eq(quotation.id, id));
  });
}

/** The same quotation with every amount taken out, for a reader who may not see prices (ADR 0040). The plan, the stays and the itinerary stay. */
function withoutPrices(p: PricedQuotation): PricedQuotation {
  return {
    ...p,
    lines: p.lines.map((l) => ({ ...l, unitCents: 0, costCents: 0, sellCents: 0 })),
    costCents: 0,
    markupPercent: 0,
    markupCents: 0,
    subtotalCents: 0,
    taxCents: 0,
    discounts: p.discounts.map((d) => ({ ...d, cents: 0 })),
    discountCents: 0,
    totalCents: 0,
    perPerson: undefined,
    occupancyRates: undefined,
  };
}

/** Look at a quotation: it is built fresh while it can still change, and read from the frozen snapshot after. */
export async function getQuotation(actor: SessionUser, id: number): Promise<QuotationView> {
  const db = getDb();
  const [row] = await db.select().from(quotation).where(eq(quotation.id, id)).limit(1);
  if (!row || !canView(actor, row)) throw notFound();
  const plan = planSchema.parse(row.plan);
  const additions = await loadAdditions(db, id);
  const misc = row.pricingBasis === "SHEET" ? [] : [...additions.misc];
  const frozen = row.lockedAt !== null || row.status === "CANCELLED";
  let priced: PricedQuotation;
  if (frozen && row.priced) priced = row.priced;
  else priced = (await priceRow(db, row, plan, additions)).priced;

  const events = await db.select().from(quotationEvent).where(eq(quotationEvent.quotationId, id)).orderBy(asc(quotationEvent.at), asc(quotationEvent.id));
  const names = await namesForQuotations(actor, [row.agentId, ...(row.managerId ? [row.managerId] : []), ...events.map((e) => e.actorId)], { authorizedByQuotation: true });
  const companies = await companyNamesForQuotations(actor, [row.agentId], { authorizedByQuotation: true });
  const chosenCompany = row.agentCompanyId ? (await companyDetailsFor([row.agentCompanyId])).get(row.agentCompanyId)?.name : undefined; // ADR 0068
  const reviewNeeded = row.reviewRequired;
  const [validityDays, paymentTerms] = await Promise.all([getSetting("quotation.validity_days", db), getSetting("quotation.payment_terms", db)]);
  const owner = isOwner(actor, row);
  const editable = canEdit(actor, row);
  // ADR 0073: an Agent sees the rate per person, the entrance fees and a band for each hotel, never the cost, the markup or the hotel rates
  const isAgentReader = actor.role === "AGENT";
  const seePrices = !isAgentReader && hasPermission(actor, PERMISSIONS.QUOTATION_PRICES_VIEW);
  let agentView: AgentView | null = null;
  if (isAgentReader) {
    const [low, mid] = await Promise.all([getSetting("pricing.hotel_band_low_usd", db), getSetting("pricing.hotel_band_mid_usd", db)]);
    agentView = { rates: priced.occupancyRates ?? null, roomBased: plan.tripType !== "TRANSPORT_ONLY", entranceFees: entranceFeesOf(priced), hotelBands: hotelBandsOf(priced, Number(low), Number(mid)) };
  }
  if (!seePrices) priced = withoutPrices(priced);
  if (isAgentReader) priced = { ...priced, discounts: [] };
  const shownPlan: Plan = isAgentReader ? { ...plan, markupPercent: null, promotionId: null } : plan;
  return {
    id: row.id,
    reference: row.reference,
    status: row.status as QuotationStatus,
    shownStatus: effectiveStatus(row.status as QuotationStatus, row.validUntil, todayIso()),
    agentId: row.agentId,
    agentCompanyId: row.agentCompanyId,
    agentName: names.get(row.agentId) ?? "Agent",
    agentCompany: chosenCompany ?? companies.get(row.agentId) ?? null,
    managerId: row.managerId,
    managerName: row.managerId ? names.get(row.managerId) ?? null : null,
    clientName: plan.clientName,
    plan: shownPlan,
    flights: effectiveFlights(plan, row.flightDetails),
    flightsEntered: row.flightDetails !== null,
    guestDetails: row.guestDetails ?? null,
    priced,
    itinerary: priced.itinerary,
    frozen,
    seePrices,
    agentView,
    pricingBasis: row.pricingBasis === "SHEET" ? "SHEET" : "PLAN",
    step: row.step,
    reviewRequired: reviewNeeded,
    reviewReason: reviewNeeded ? reviewDecision("AGENT").reason : reviewDecision("MANAGER").reason,
    lastComment: row.lastComment,
    validUntil: row.validUntil,
    validityDays: Number(validityDays),
    paymentTerms: String(paymentTerms),
    misc: seePrices ? misc : [], // amounts: not for a reader without the prices permission
    extraKm: { km: additions.extraKm, note: additions.extraKmNote },
    // ADR 0073: the comment of a cost event (a toll, an added cost, the costing sheet) can carry an amount, so an Agent is not shown it
    events: events.map((e) => ({ id: e.id, at: e.at, actorName: names.get(e.actorId) ?? "System", kind: e.kind, comment: isAgentReader && COST_EVENT_KINDS.has(e.kind) ? null : e.comment })),
    can: {
      sheet: canUseSheet(actor, row),
      seeSheet: canSeeSheet(actor, row),
      edit: editable,
      submit: editable && priced.complete,
      // ADR 0027: an Agent never finalizes: the reviewer approves. Only a Manager or Head Office planning their own trip can, where no review is needed.
      finalize: editable && priced.complete && !reviewNeeded && actor.role !== "AGENT",
      // ADR 0027: after the reviewer's approval ("H/O confirmed") the owner gives the final confirmation that the client accepted, within the validity.
      agentConfirm: owner && row.status === "FINALIZED" && effectiveStatus(row.status as QuotationStatus, row.validUntil, todayIso()) === "FINALIZED" && hasPermission(actor, PERMISSIONS.QUOTATION_CREATE),
      review: canReview(actor, row),
      addMisc: canAddMisc(actor, row) && row.pricingBasis !== "SHEET",
      setExtraKm: canAddMisc(actor, row), // on a sheet-priced quotation the sheet counts it in its kilometres
      transportExtras: canAddMisc(actor, row) && row.pricingBasis !== "SHEET", // a sheet-priced quotation ignores them: its Extra distance and the sheet's own costs apply
      cancel: canCancel(actor, row),
      withdraw: owner && row.status === "SUBMITTED",
      duplicate: owner && hasPermission(actor, PERMISSIONS.QUOTATION_CREATE),
    },
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    finalizedAt: row.finalizedAt,
  };
}

export type QuotationFilters = { status?: QuotationStatus | "EXPIRED" | "OPEN" | "BOOKINGS" | "LEAVING_SOON"; q?: string; page?: number; pageSize?: number; awaitingMyReview?: boolean; /** The date "today" counts from (tests); defaults to today. */ today?: string; /** Only these quotations (a dashboard tile's own list; the booking module says which). */ ids?: number[] };

export async function listQuotations(actor: SessionUser, filters: QuotationFilters = {}): Promise<{ items: QuotationListItem[]; total: number; page: number; pageSize: number }> {
  const db = getDb();
  const pageSize = filters.pageSize ?? 20;
  const page = Math.max(filters.page ?? 1, 1);
  const today = filters.today ?? todayIso();
  const where = and(
    visibilityFilter(actor),
    filters.ids ? (filters.ids.length ? inArray(quotation.id, filters.ids) : sql`false`) : undefined,
    filters.status === "EXPIRED"
      ? and(eq(quotation.status, "FINALIZED"), sql`${quotation.validUntil} < ${today}`)
      : filters.status === "FINALIZED"
        ? and(eq(quotation.status, "FINALIZED"), or(sql`${quotation.validUntil} is null`, sql`${quotation.validUntil} >= ${today}`))
        : filters.status === "OPEN"
          ? inArray(quotation.status, ["DRAFT", "SUBMITTED"])
          : filters.status === "BOOKINGS"
            ? inArray(quotation.status, ["AGENT_CONFIRMED", "CONVERTED", "CONFIRMED", "IN_PROGRESS"])
            : filters.status === "LEAVING_SOON"
              ? // the dashboards' "Leaving soon" tile: booked trips that have not started and start within LEAVING_SOON_DAYS
                and(inArray(quotation.status, ["CONVERTED", "CONFIRMED"]), sql`${quotation.startDate} between ${today} and ${addDaysIso(today, LEAVING_SOON_DAYS)}`)
              : filters.status
            ? eq(quotation.status, filters.status)
            : undefined,
    filters.q ? or(ilike(quotation.reference, `%${filters.q}%`), ilike(quotation.clientName, `%${filters.q}%`)) : undefined,
    filters.awaitingMyReview
      ? and(
          eq(quotation.status, "SUBMITTED"),
          undefined,
        )
      : undefined,
  );
  const [{ n } = { n: 0 }] = await db.select({ n: count() }).from(quotation).where(where);
  const rows = await db
    .select()
    .from(quotation)
    .where(where)
    .orderBy(desc(quotation.updatedAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  const names = await namesForQuotations(actor, rows.map((r) => r.agentId), { authorizedByQuotation: true });
  return {
    items: rows.map((r) => ({
      id: r.id,
      reference: r.reference,
      status: effectiveStatus(r.status as QuotationStatus, r.validUntil, today),
      clientName: r.clientName ?? "",
      tripType: r.tripType,
      startDate: r.startDate,
      endDate: r.endDate,
      nights: r.nights,
      guests: r.adults + r.kids + r.infants,
      totalCents: hasPermission(actor, PERMISSIONS.QUOTATION_PRICES_VIEW) ? r.totalCents : null,
      agentId: r.agentId,
      agentName: names.get(r.agentId) ?? "Agent",
      reviewRequired: r.reviewRequired,
      returned: r.status === "DRAFT" && r.lastComment !== null,
      basis: r.pricingBasis === "SHEET" ? "SHEET" : "PLAN",
      updatedAt: r.updatedAt,
      step: r.step,
    })),
    total: n,
    page,
    pageSize,
  };
}

/** For the dashboard (FR-1.2): how many quotations are in each state, within what the user may see. */
export async function quotationCounts(actor: SessionUser): Promise<{ draft: number; submitted: number; finalized: number; agentConfirmed: number; expired: number; awaitingReview: number; converted: number; confirmed: number; inProgress: number; completed: number }> {
  const db = getDb();
  const scope = visibilityFilter(actor);
  const today = todayIso();
  const rows = await db
    .select({ status: quotation.status, validUntil: quotation.validUntil, n: count() })
    .from(quotation)
    .where(scope)
    .groupBy(quotation.status, quotation.validUntil);
  const out = { draft: 0, submitted: 0, finalized: 0, agentConfirmed: 0, expired: 0, awaitingReview: 0, converted: 0, confirmed: 0, inProgress: 0, completed: 0 };
  for (const r of rows) {
    if (r.status === "DRAFT") out.draft += r.n;
    else if (r.status === "SUBMITTED") {
      out.submitted += r.n;
      if (canReviewAny(actor)) out.awaitingReview += r.n;
    } else if (r.status === "FINALIZED") {
      if (r.validUntil !== null && r.validUntil < today) out.expired += r.n;
      else out.finalized += r.n;
    } else if (r.status === "AGENT_CONFIRMED") out.agentConfirmed += r.n;
    else if (r.status === "CONVERTED") out.converted += r.n;
    else if (r.status === "CONFIRMED") out.confirmed += r.n;
    else if (r.status === "IN_PROGRESS") out.inProgress += r.n;
    else if (r.status === "COMPLETED") out.completed += r.n;
  }
  return out;
}

/** ADR 0029: a submitted quotation waits in one pool; every Manager and Head Office can review it. */
function canReviewAny(actor: SessionUser): boolean {
  return hasPermission(actor, PERMISSIONS.QUOTATION_REVIEW);
}

// ---------------------------------------------------------------------------------------------------------------------
// Workflow (FR-10)
// ---------------------------------------------------------------------------------------------------------------------

async function priceFor(tx: Tx, row: Row) {
  return priceRow(tx, row, planSchema.parse(row.plan), await loadAdditions(tx, row.id));
}

function assertComplete(result: { priced: PricedQuotation }) {
  const first = result.priced.issues.find((i) => i.severity === "error");
  if (first) throw new DomainError("incomplete", `This quotation is not complete yet: ${first.message}`);
}

/** FR-10.2: the Agent sends a complete Draft for review. It waits in the pool for any Manager (ADR 0029). */
export async function submitForReview(actor: SessionUser, id: number): Promise<void> {
  await getDb().transaction(async (tx) => {
    const row = await lockRow(tx, id);
    if (!canView(actor, row)) throw notFound();
    if (!canEdit(actor, row)) throw new DomainError("locked", "Only the Agent who owns a Draft can submit it.");
    const priced = await priceFor(tx, row);
    assertComplete(priced);
    const review = reviewDecision(actor.role);
    await tx
      .update(quotation)
      .set({
        plan: priced.plan,
        priced: priced.priced,
        ...columnsFor(priced.plan, priced.priced),
        status: "SUBMITTED",
        managerId: null,
        reviewRequired: review.required,
        submittedAt: new Date(),
        updatedAt: new Date(),
        version: row.version + 1,
      })
      .where(eq(quotation.id, id));
    await recordEvent(tx, id, actor.id, "SUBMITTED", null, { total: priced.priced.totalCents, reviewRequired: review.required });
    // ADR 0041: the Managers are told that a quotation waits for review (not for one that needs nobody else's review)
    await publishEvent(tx, {
      type: "quotation.submitted",
      subjectType: "quotation",
      subjectId: String(id),
      payload: { quotationId: id, reference: row.reference, agentId: row.agentId, clientName: row.clientName, actorId: actor.id, totalCents: priced.priced.totalCents, reviewRequired: review.required },
    });
    await audit(tx, { actor: actor.id, action: "quotation.submitted", subjectType: "quotation", subjectId: String(id), detail: { reviewRequired: review.required } });
  });
}

/**
 * A reviewer priced the quotation on the costing sheet (ADR 0007). When it goes back to the Agent, who never sees the sheet, the
 * plan prices it again; the Manager's sheet is kept and can be applied again at the next review.
 */
async function revertReviewerSheet(tx: Tx, row: Row, actor: SessionUser): Promise<void> {
  if (row.pricingBasis !== "SHEET") return;
  const [last] = await tx
    .select({ kind: quotationEvent.kind, actorId: quotationEvent.actorId })
    .from(quotationEvent)
    .where(and(eq(quotationEvent.quotationId, row.id), inArray(quotationEvent.kind, ["SHEET_ON", "SHEET_OFF"])))
    .orderBy(desc(quotationEvent.id))
    .limit(1);
  if (!last || last.kind !== "SHEET_ON" || last.actorId === row.agentId) return; // the owner chose the sheet themselves: it stays
  const { plan, priced } = await priceRow(tx, row, planSchema.parse(row.plan), await loadAdditions(tx, row.id), null);
  await tx.update(quotation).set({ pricingBasis: "PLAN", plan, priced, ...columnsFor(plan, priced) }).where(eq(quotation.id, row.id));
  await recordEvent(tx, row.id, actor.id, "SHEET_OFF", "Priced on the plan again: it went back to the Agent");
}

/** The Agent takes a submitted quotation back to work on it. */
export async function withdrawSubmission(actor: SessionUser, id: number): Promise<void> {
  await getDb().transaction(async (tx) => {
    const row = await lockRow(tx, id);
    if (!canView(actor, row) || !isOwner(actor, row)) throw notFound();
    if (row.status !== "SUBMITTED") throw new DomainError("state", "This quotation is not waiting for review.");
    await tx.update(quotation).set({ status: "DRAFT", updatedAt: new Date(), version: row.version + 1 }).where(eq(quotation.id, id));
    await recordEvent(tx, id, actor.id, "WITHDRAWN");
    await revertReviewerSheet(tx, row, actor);
  });
}

/** FR-10.3: the Manager returns it to the Agent with comments; the loop repeats until it is approved. */
export async function returnToAgent(actor: SessionUser, id: number, comment: string): Promise<void> {
  const text = comment.trim();
  if (!text) throw new DomainError("invalid", "Say what the Agent should change.", { comment: "Required: tell the Agent what to change" });
  if (text.length > 2000) throw new DomainError("invalid", "Keep the comment under 2,000 characters.", { comment: "At most 2,000 characters" });
  await getDb().transaction(async (tx) => {
    const row = await lockRow(tx, id);
    if (!canView(actor, row)) throw notFound();
    if (!canReview(actor, row)) throw forbidden();
    await tx.update(quotation).set({ status: "DRAFT", lastComment: text, managerId: actor.id, updatedAt: new Date(), version: row.version + 1 }).where(eq(quotation.id, id));
    await recordEvent(tx, id, actor.id, "RETURNED", text);
    await publishEvent(tx, {
      type: "quotation.returned",
      subjectType: "quotation",
      subjectId: String(id),
      payload: { quotationId: id, reference: row.reference, agentId: row.agentId, clientName: row.clientName, comment: text, managerName: `${actor.firstName} ${actor.lastName}`.trim() },
    });
    await revertReviewerSheet(tx, row, actor);
    await audit(tx, { actor: actor.id, action: "quotation.returned", subjectType: "quotation", subjectId: String(id) });
  });
}

/** Lock the itinerary and price as presented to the client (FR-10.4). */
async function lockFinalized(tx: Tx, row: Row, actor: SessionUser, kind: "APPROVED" | "FINALIZED", comment: string | null) {
  const result = await priceFor(tx, row);
  assertComplete(result);
  // an arrival day charge with no price is only a warning for the Agent; it cannot be approved until Head Office has set a price (ADR 0050)
  const unpriced = result.priced.issues.find((i) => i.code.startsWith("arrival_price_"));
  if (unpriced) throw new DomainError("incomplete", `This quotation is not complete yet: ${unpriced.message.replace(", so it is not in the price yet.", ".")} Head Office sets the price in Master data first.`);
  const validityDays = Number(await getSetting("quotation.validity_days", tx));
  const until = new Date(Date.now() + validityDays * 86_400_000).toISOString().slice(0, 10);
  const now = new Date();
  await tx
    .update(quotation)
    .set({
      plan: result.plan,
      priced: result.priced,
      ...columnsFor(result.plan, result.priced),
      status: "FINALIZED",
      managerId: kind === "APPROVED" ? actor.id : row.managerId, // the Manager who approved it
      lockedAt: now,
      finalizedAt: now,
      validUntil: until,
      lastComment: comment ?? row.lastComment,
      updatedAt: now,
      version: row.version + 1,
    })
    .where(eq(quotation.id, row.id));
  await recordEvent(tx, row.id, actor.id, kind, comment, { total: result.priced.totalCents, validUntil: until });
  // FR-10.5 / FR-13.1: the notification module tells the Agent when it reads this event (ADR 0011).
  await publishEvent(tx, {
    type: "quotation.finalized",
    subjectType: "quotation",
    subjectId: String(row.id),
    payload: { quotationId: row.id, reference: row.reference, agentId: row.agentId, clientName: row.clientName, totalCents: result.priced.totalCents, validUntil: until, by: kind, managerName: kind === "APPROVED" ? `${actor.firstName} ${actor.lastName}`.trim() : null },
  });
  await audit(tx, { actor: actor.id, action: "quotation.finalized", subjectType: "quotation", subjectId: String(row.id), detail: { by: kind, agentId: row.agentId, reference: row.reference, total: result.priced.totalCents } });
}

/** FR-10.3, FR-10.4: the Manager approves the submitted quotation, which then becomes Finalized. */
export async function approveQuotation(actor: SessionUser, id: number, comment = ""): Promise<void> {
  await getDb().transaction(async (tx) => {
    const row = await lockRow(tx, id);
    if (!canView(actor, row)) throw notFound();
    if (!canReview(actor, row)) throw forbidden();
    await lockFinalized(tx, row, actor, "APPROVED", comment.trim() || null);
  });
}

/** FR-10.4: where no review is needed, the Agent finalizes once the client accepts. */
export async function finalizeQuotation(actor: SessionUser, id: number): Promise<void> {
  await getDb().transaction(async (tx) => {
    const row = await lockRow(tx, id);
    if (!canView(actor, row)) throw notFound();
    if (!canEdit(actor, row)) throw new DomainError("locked", "Only the Agent who owns a Draft can finalize it.");
    if (actor.role === "AGENT") throw new DomainError("review_required", "Send this to your Manager: the Manager approves every quotation.");
    const review = reviewDecision(actor.role);
    if (review.required) throw new DomainError("review_required", `Send this to your Manager first. ${review.reason}`);
    await lockFinalized(tx, row, actor, "FINALIZED", null);
  });
}

export async function cancelQuotation(actor: SessionUser, id: number, reason: string): Promise<void> {
  await getDb().transaction(async (tx) => {
    const row = await lockRow(tx, id);
    if (!canView(actor, row)) throw notFound();
    if (!canCancel(actor, row)) throw forbidden();
    const why = reason.trim().slice(0, 500) || null;
    await tx.update(quotation).set({ status: "CANCELLED", cancelledAt: new Date(), cancelReason: why, updatedAt: new Date(), version: row.version + 1 }).where(eq(quotation.id, id));
    await recordEvent(tx, id, actor.id, "CANCELLED", why);
    await audit(tx, { actor: actor.id, action: "quotation.cancelled", subjectType: "quotation", subjectId: String(id) });
  });
}

/** Start a new Draft from an existing one (a Finalized quotation is locked, so changes start here). Manager-added costs are not copied. */
export async function duplicateQuotation(actor: SessionUser, id: number): Promise<{ id: number }> {
  assertAgent(actor);
  const db = getDb();
  const [row] = await db.select().from(quotation).where(eq(quotation.id, id)).limit(1);
  if (!row || !canView(actor, row)) throw notFound();
  const plan = planSchema.parse(row.plan);
  // The Manager's driver costs, trip expenses and extra touring distance belong to that review and are the reviewer's to set (ADR 0026): a copy starts without them.
  // ADR 0068: a Manager's copy is for the same Agent company as the original.
  const companyId = row.agentCompanyId ?? (await companyIdsOfUsers([row.agentId])).get(row.agentId) ?? null;
  const copy = await createQuotation(actor, { ...plan, clientName: plan.clientName ? `${plan.clientName} (copy)` : "", promotionId: null, transport: { ...plan.transport, costs: [], extraKm: [] } }, { companyId, copied: true });
  await recordEvent(db, copy.id, actor.id, "COPIED", `Copied from ${row.reference}`);
  // A quotation priced on the costing sheet keeps its sheet in the copy (for those who may use it).
  if (row.pricingBasis === "SHEET" && row.costing && hasPermission(actor, PERMISSIONS.QUOTATION_COSTING_SHEET)) {
    await db.update(quotation).set({ pricingBasis: "SHEET", costing: row.costing }).where(eq(quotation.id, copy.id));
    await savePlan(actor, copy.id, (p) => p);
  }
  return copy;
}

