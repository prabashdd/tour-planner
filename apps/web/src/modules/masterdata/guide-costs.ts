/** The guide cost scheme (ADR 0052): what the driver or guide who travels with the group costs, in rupees, and the hotels that give them a room. */
import { asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { DomainError, parseUsd, toDecimalString, type Cents } from "@/modules/shared";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import { check, logChange, notFound } from "./manage-common";
import * as t from "./schema";

export type GuideTypeCode = "DRIVER" | "CHAUFFEUR" | "NATIONAL";
export type GuideCost = {
  id: number;
  guideType: GuideTypeCode;
  person: GuideTypeCode;
  kind: "FEE" | "ACCOMMODATION";
  onlyIfHotelLacks: boolean;
  /** Rupees, as whole rupee cents ("2000.00" is 200000). */
  amountLkrCents: Cents;
  sort: number;
  active: boolean;
};

const toRow = (r: typeof t.guideCost.$inferSelect): GuideCost => ({
  id: r.id,
  guideType: r.guideType as GuideTypeCode,
  person: r.person as GuideTypeCode,
  kind: r.kind as "FEE" | "ACCOMMODATION",
  onlyIfHotelLacks: r.onlyIfHotelLacks,
  amountLkrCents: parseUsd(r.amountLkr),
  sort: r.sort,
  active: r.active,
});

const ORDER: GuideTypeCode[] = ["DRIVER", "CHAUFFEUR", "NATIONAL"];

/** Every guide cost, grouped by guide choice in the order the planner offers them, switched-off rows included. */
export async function listGuideCosts(db: DbOrTx = getDb()): Promise<GuideCost[]> {
  const rows = (await db.select().from(t.guideCost).orderBy(asc(t.guideCost.sort), asc(t.guideCost.id))).map(toRow);
  return ORDER.flatMap((type) => rows.filter((r) => r.guideType === type));
}

const schema = z.object({
  amountLkr: z.string().trim().min(1, "Enter the amount in rupees"),
  /** Left out: keep the rule as it is. */
  onlyIfHotelLacks: z.boolean().optional(),
  active: z.boolean(),
});
export type GuideCostInput = z.input<typeof schema>;

/** Change what a row of the scheme charges: its amount in rupees, whether it applies only where the hotel gives no room, and whether it is used. */
export async function saveGuideCost(actor: string, id: number, input: GuideCostInput): Promise<void> {
  const v = check(schema, input);
  let amount: Cents;
  try {
    amount = parseUsd(v.amountLkr);
    if (amount < 0) throw new Error();
  } catch {
    const message = "Enter the amount in rupees, for example 2000 or 2500.50.";
    throw new DomainError("invalid", message, { amountLkr: message });
  }
  await getDb().transaction(async (tx) => {
    const res = await tx.update(t.guideCost).set({ amountLkr: toDecimalString(amount), ...(v.onlyIfHotelLacks === undefined ? {} : { onlyIfHotelLacks: v.onlyIfHotelLacks }), active: v.active }).where(eq(t.guideCost.id, id)).returning({ id: t.guideCost.id });
    if (!res.length) throw notFound("guide cost");
    await logChange(tx, actor, "guide_cost", "updated", id, { amountLkr: toDecimalString(amount), onlyIfHotelLacks: v.onlyIfHotelLacks ?? null, active: v.active });
  });
}

/** Of these hotels, the ones that give the guide or driver a room (so the accommodation charge of the scheme does not apply there). */
export async function propertiesWithGuideAccommodation(ids: readonly number[], db: DbOrTx = getDb()): Promise<Set<number>> {
  if (!ids.length) return new Set();
  const rows = await db.select({ id: t.property.id, offers: t.property.guideAccommodation }).from(t.property).where(inArray(t.property.id, [...ids]));
  return new Set(rows.filter((r) => r.offers).map((r) => r.id));
}
