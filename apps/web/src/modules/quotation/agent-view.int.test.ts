import { beforeEach, describe, expect, it } from "vitest";
import { makeUser, resetDatabase, testCompanyId } from "@/test/db";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { companyIdsOfUsers } from "@/modules/identity/server";
import * as md from "@/modules/masterdata/server";
import { getDb } from "@/modules/shared/server";
import { isDomainError } from "@/modules/shared";
import { approveQuotation, createQuotation, getQuotation, savePricing, setReviewPromotion, submitForReview } from "./server";

let w: World;
let agent: Awaited<ReturnType<typeof makeUser>>;
let manager: Awaited<ReturnType<typeof makeUser>>;
let admin: Awaited<ReturnType<typeof makeUser>>;

async function fails(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (isDomainError(error)) return error;
    throw error;
  }
  throw new Error("expected the call to fail");
}

beforeEach(async () => {
  await resetDatabase();
  w = await buildWorld();
  agent = await makeUser("AGENT");
  manager = await makeUser("MANAGER");
  admin = await makeUser("ADMIN");
});

describe("what an Agent is shown of a quotation (ADR 0073)", () => {
  it("is given no cost, markup, hotel rate or discount", async () => {
    const id = await completeDraft(w, agent.user);
    const q = await getQuotation(agent.user, id);
    expect(q.seePrices).toBe(false);
    expect(q.agentView).not.toBeNull();
    expect(q.agentView!.roomBased).toBe(true);
    const p = q.priced;
    expect([p.totalCents, p.subtotalCents, p.taxCents, p.costCents, p.markupCents, p.markupPercent, p.discountCents]).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(p.lines.every((l) => l.unitCents === 0 && l.costCents === 0 && l.sellCents === 0)).toBe(true);
    expect(p.occupancyRates).toBeUndefined(); // the rates are in agentView, and nowhere else
    expect(p.perPerson).toBeUndefined();
    expect(q.plan.markupPercent).toBeNull();
    expect(q.misc).toEqual([]);
  });

  it("shows the rate per person for a single and a double room, worked out from the same plan", async () => {
    const id = await completeDraft(w, agent.user);
    const full = (await getQuotation(admin.user, id)).priced;
    const shared = full.lines.filter((l) => l.section !== "ACCOMMODATION").reduce((s, l) => s + l.sellCents, 0) + full.taxCents - full.discountCents;
    const rates = (await getQuotation(agent.user, id)).agentView!.rates!;
    // the double room: each hotel 100.00 a night for two, so 100.00 a person a night, two nights in each hotel, with the 10% markup
    expect(rates.double).toBe(22_000 + Math.round(shared / 2));
    // the single room: 70.00 a night in each hotel
    expect(rates.single).toBe(30_800 + Math.round(shared / 2));
    expect(rates.triple).toBeNull(); // the hotels have no rate for three in a room
  });

  it("shows the entrance fees with the 18% VAT in them, and a band for each hotel", async () => {
    const id = await completeDraft(w, agent.user);
    const view = (await getQuotation(agent.user, id)).agentView!;
    // the Temple, 2 guests at 20.00: 40.00 + 10% markup = 44.00, with 18% VAT
    expect(view.entranceFees).toHaveLength(1);
    expect(view.entranceFees[0]).toMatchObject({ quantity: 2, amountCents: 5_192 });
    // a double room costs 100.00 a night: the $ band (up to 100)
    expect(view.hotelBands).toEqual([
      { position: 0, band: "$" },
      { position: 1, band: "$" },
    ]);
  });

  it("has no rates until the plan is complete", async () => {
    const { id } = await createQuotation(agent.user);
    expect((await getQuotation(agent.user, id)).agentView).toMatchObject({ rates: null, entranceFees: [], hotelBands: [] });
  });

  it("gives a Manager the whole price, as before", async () => {
    const own = await completeDraft(w, manager.user);
    const q = await getQuotation(manager.user, own);
    expect(q.agentView).toBeNull();
    expect(q.seePrices).toBe(true);
    expect(q.priced.totalCents).toBeGreaterThan(0);
    expect(q.priced.lines.some((l) => l.section === "ACCOMMODATION" && l.costCents > 0)).toBe(true);
  });

  it("does not let an Agent set the markup or an offer", async () => {
    const id = await completeDraft(w, agent.user);
    expect((await fails(savePricing(agent.user, id, { markupPercent: 50, promotionId: null }))).code).toBe("forbidden");
  });
});

describe("the markup of an Agent company (ADR 0073)", () => {
  it("is the company's, set in master data; a Draft follows it, and without one the Settings default applies", async () => {
    const id = await completeDraft(w, agent.user);
    const companyId = (await companyIdsOfUsers([agent.id])).get(agent.id)!;
    expect((await getQuotation(admin.user, id)).priced.markupPercent).toBe(10); // the default
    await md.setAgentCompanyMarkup(manager.id, companyId, 25);
    expect(await md.agentCompanyMarkupFor(companyId)).toBe(25);
    expect([...(await md.listAgentCompanyMarkups()).entries()]).toEqual([[companyId, 25]]);
    const q = await getQuotation(admin.user, id);
    expect(q.priced.markupPercent).toBe(25);
    expect(q.priced.totalCents).toBeGreaterThan(0);
    // a quotation made now starts from it
    const { id: next } = await createQuotation(agent.user);
    expect((await getQuotation(admin.user, next)).plan.markupPercent).toBe(25);
    await md.setAgentCompanyMarkup(manager.id, companyId, null);
    expect(await md.agentCompanyMarkupFor(companyId)).toBeNull();
    expect((await getQuotation(admin.user, id)).priced.markupPercent).toBe(10);
  });

  it("is kept between 0 and 100", async () => {
    const companyId = await testCompanyId();
    expect((await fails(md.setAgentCompanyMarkup(manager.id, companyId, 101))).fieldErrors?.markupPercent).toBeTruthy();
    expect((await fails(md.setAgentCompanyMarkup(manager.id, companyId, -1))).fieldErrors?.markupPercent).toBeTruthy();
    await fails(md.setAgentCompanyMarkup(manager.id, "not a company", 5));
    await md.setAgentCompanyMarkup(manager.id, companyId, 0);
    expect(await md.agentCompanyMarkupFor(companyId)).toBe(0);
  });

  it("does not change a Manager's own quotation", async () => {
    const own = await completeDraft(w, manager.user, { markup: 12 });
    const companyId = await testCompanyId();
    await md.setAgentCompanyMarkup(manager.id, companyId, 30);
    expect((await getQuotation(manager.user, own)).priced.markupPercent).toBe(12);
  });
});

describe("the special offer is the Manager's (ADR 0073)", () => {
  it("is applied by the Manager and the Agent sees no discount, only the lower rate", async () => {
    const id = await completeDraft(w, agent.user);
    await submitForReview(agent.user, id);
    const before = (await getQuotation(agent.user, id)).agentView!.rates!.double!;
    const [p] = await getDb().insert(md.promotion).values({ name: "Early bird", type: "PERCENTAGE", validFrom: "2026-01-01", validTo: "2099-12-31" }).returning();
    await md.setRate("11111111-1111-1111-1111-111111111111", { family: "PROMOTION_VALUE", subjectId: p!.id, amount: "10", currency: "PERCENT", effectiveFrom: "2026-01-01" });
    await setReviewPromotion(manager.user, id, p!.id);
    const q = await getQuotation(agent.user, id);
    expect(q.priced.discounts).toEqual([]);
    expect(q.plan.promotionId).toBeNull();
    expect(q.agentView!.rates!.double!).toBeLessThan(before);
    expect((await getQuotation(manager.user, id)).priced.discounts).toHaveLength(1);
    // an Agent cannot apply one, and a Finalized quotation keeps the rates it was approved at
    await fails(setReviewPromotion(agent.user, id, p!.id));
    await approveQuotation(manager.user, id);
    const frozen = (await getQuotation(agent.user, id)).agentView!.rates;
    await md.setAgentCompanyMarkup(manager.id, (await companyIdsOfUsers([agent.id])).get(agent.id)!, 40);
    expect((await getQuotation(agent.user, id)).agentView!.rates).toEqual(frozen);
  });
});
