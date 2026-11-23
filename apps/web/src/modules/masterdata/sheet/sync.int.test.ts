import { and, eq, isNull } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "@/test/db";
import { auditLog, getDb } from "@/modules/shared/server";
import { saveSettings } from "@/modules/settings/server";
import { priceRoom } from "../hotels";
import * as t from "../schema";
import { memorySource } from "./google";
import type { RawTabs } from "./parse";
import { getSyncRun, listSyncRuns, runRateSync } from "./run";

const ACTOR = "11111111-1111-1111-1111-111111111111";

type Rows = Record<string, string[][]>;

const HEADERS = {
  Hotels: ["Hotel", "Currency", "Tax included", "Service charge included", "Status"],
  Periods: ["Hotel", "Period", "From", "To", "Market"],
  Rooms: ["Hotel", "Room", "Category", "Pricing unit", "Max total", "Max adults", "Max children", "Max extra beds"],
  Rates: ["Hotel", "Period", "Room", "Meal plan", "Occupancy", "Amount"],
  Supplements: ["Hotel", "Kind", "Label", "Amount", "Unit", "Compulsory", "Applies on"],
  "Child policy": ["Hotel", "Applies to", "Age from", "Age to", "Bed arrangement", "Charge", "Percent"],
  "Cancellation & stay": ["Rule", "Hotel", "Within days", "Penalty percent", "Penalty basis", "From", "To", "Min nights"],
} as const;

function sheet(rows: Partial<Rows> = {}): RawTabs {
  const base: Rows = {
    Hotels: [["Hill Hotel", "USD", "yes", "no", ""]],
    Periods: [
      ["Hill Hotel", "Winter", "2027-01-01", "2027-04-30", ""],
      ["Hill Hotel", "Summer", "2027-05-01", "2027-12-31", ""],
    ],
    Rooms: [["Hill Hotel", "Deluxe", "Deluxe", "", "4", "3", "2", "1"]],
    Rates: [
      ["Hill Hotel", "Winter", "Deluxe", "BB", "DBL", "200"],
      ["Hill Hotel", "Winter", "Deluxe", "BB", "SGL", "150"],
      ["Hill Hotel", "Summer", "Deluxe", "BB", "DBL", "170"],
    ],
    Supplements: [["Hill Hotel", "EXTRA_BED", "Additional bed", "30", "PER_NIGHT", "no", ""]],
    "Child policy": [["Hill Hotel", "ACCOMMODATION", "2", "12", "SHARING", "PERCENT", "50"]],
    "Cancellation & stay": [
      ["CANCELLATION", "Hill Hotel", "21", "100", "WHOLE_STAY", "", "", ""],
      ["MIN_STAY", "Hill Hotel", "", "", "", "2027-12-23", "2027-12-31", "3"],
    ],
  };
  const merged = { ...base, ...rows };
  return Object.fromEntries(Object.entries(HEADERS).map(([tab, header]) => [tab, [[...header], ...(merged[tab] ?? [])]]));
}

async function sync(tabs: RawTabs, options: { apply?: boolean; trigger?: "MANUAL" | "CRON" } = {}) {
  const outcome = await runRateSync({ actor: ACTOR, trigger: options.trigger ?? "MANUAL", source: memorySource(tabs), apply: options.apply });
  if (outcome.skipped) throw new Error(`skipped: ${outcome.reason}`);
  const run = await getSyncRun(outcome.runId);
  return { ...outcome, diff: run!.diff! };
}

let hill: typeof t.property.$inferSelect;
let kandyId: number;
beforeEach(async () => {
  await resetDatabase();
  const db = getDb();
  const [d] = await db.insert(t.destination).values({ name: "Kandy" }).returning();
  kandyId = d!.id;
  [hill] = await db.insert(t.property).values({ name: "Hill Hotel", destinationId: d!.id, code: "HILL", babyCot: "COMPLIMENTARY" }).returning() as [typeof hill];
  await db.insert(t.property).values([
    { name: "Twin Hotel", destinationId: d!.id },
    { name: "twin  hotel", destinationId: d!.id },
  ]);
  await db.insert(t.season).values({ code: "STANDARD", name: "Standard" });
});

const hillNow = async () => (await getDb().select().from(t.property).where(eq(t.property.id, hill.id)))[0]!;

describe("rate sync", () => {
  it("previews without writing anything", async () => {
    const r = await sync(sheet(), { apply: false });
    expect(r.status).toBe("PREVIEW");
    expect(r.counts).toMatchObject({ "hotel.changed": 1, "period.new": 2, "room.new": 1, "rate.new": 3, "supplement.new": 1, errors: 0 });
    expect(await getDb().select().from(t.ratePeriod)).toHaveLength(0);
    expect(await getDb().select().from(t.propertyRoom)).toHaveLength(0);
    expect(await hillNow()).toMatchObject({ ratesConfirmed: false, rateTaxIncluded: null });
  });

  it("applies a clean sheet and the hotel can then be priced", async () => {
    const r = await sync(sheet());
    expect(r.status).toBe("APPLIED");
    expect(r.diff.errors).toEqual([]);
    expect(await hillNow()).toMatchObject({ rateCurrency: "USD", rateTaxIncluded: true, rateServiceChargeIncluded: false, ratesConfirmed: true, rated: true });
    expect(await getDb().select().from(t.rateCancellationRule)).toHaveLength(1);
    expect(await getDb().select().from(t.rateStayRule)).toHaveLength(1);

    const [room] = await getDb().select().from(t.propertyRoom);
    const price = await priceRoom(room!.id, { checkIn: "2027-04-29", nights: 3, mealPlan: "BB", adults: 2, childAges: [8] });
    expect(price.ok).toBe(true);
    if (price.ok) {
      // 2 winter nights at 200 + 1 summer night at 170, plus a child at 50% of half the double rate
      expect(price.total.cents).toBe((200 * 2 + 170 + 100 * 2 * 0.5 + 85 * 0.5) * 100);
      expect(price.terms).toMatchObject({ taxIncluded: true, serviceChargeIncluded: false });
    }
    expect(await getDb().select().from(auditLog).where(eq(auditLog.action, "masterdata.rate_sync"))).toHaveLength(1);
    expect((await listSyncRuns())[0]).toMatchObject({ status: "APPLIED", trigger: "MANUAL" });
  });

  it("changes nothing on a second identical run", async () => {
    await sync(sheet());
    const again = await sync(sheet());
    expect(again.status).toBe("APPLIED");
    expect(again.diff.entries).toEqual([]);
    expect(await getDb().select().from(t.roomRate)).toHaveLength(3);
  });

  it("closes the old rate and opens a new one when an amount changes", async () => {
    await sync(sheet());
    const changed = sheet();
    changed.Rates![1]![5] = "210";
    const r = await sync(changed);
    expect(r.diff.entries).toEqual([expect.objectContaining({ kind: "rate", action: "changed", before: "USD 200.00", after: "USD 210.00" })]);
    const rows = await getDb().select().from(t.roomRate).where(eq(t.roomRate.occupancy, "DBL"));
    expect(rows).toHaveLength(3);
    expect(rows.filter((x) => x.supersededAt !== null)).toHaveLength(1);
    const [room] = await getDb().select().from(t.propertyRoom);
    const price = await priceRoom(room!.id, { checkIn: "2027-02-01", nights: 1, mealPlan: "BB", adults: 2 });
    expect(price.ok && price.total.cents).toBe(21000);
  });

  it("only flags rates that disappear, and restores them when they return", async () => {
    await sync(sheet());
    const fewer = sheet({ Rates: sheet().Rates!.slice(1, 3) });
    const flagged = await sync(fewer);
    expect(flagged.diff.entries.filter((e) => e.action === "flagged")).toEqual([expect.objectContaining({ kind: "rate", label: expect.stringContaining("Summer") })]);
    const open = await getDb().select().from(t.roomRate).where(isNull(t.roomRate.supersededAt));
    expect(open).toHaveLength(3); // nothing ended
    expect(open.filter((r) => r.missingSince !== null)).toHaveLength(1);

    const back = await sync(sheet());
    expect(back.diff.entries).toEqual([expect.objectContaining({ kind: "rate", action: "restored" })]);
    expect((await getDb().select().from(t.roomRate).where(and(isNull(t.roomRate.supersededAt)))).every((r) => r.missingSince === null)).toBe(true);

    // A hotel that is not on the Hotels tab any more (another hotel is) is left alone: nothing of it is flagged or ended
    await getDb().insert(t.property).values({ name: "Cliff Hotel", destinationId: kandyId });
    const other = sheet({ Hotels: [["Cliff Hotel", "USD", "", "", ""]], Periods: [], Rooms: [], Rates: [], Supplements: [], "Child policy": [], "Cancellation & stay": [] });
    const gone = await sync(other);
    expect(gone.diff.entries.filter((e) => e.action === "flagged")).toEqual([]);
    expect(await hillNow()).toMatchObject({ ratesConfirmed: true });
  });

  it("reports bad rows by sheet row, skips them, and applies the rest", async () => {
    const tabs = sheet({
      Rates: [
        ["Hill Hotel", "Winter", "Deluxe", "BB", "DBL", "200"],
        ["Nowhere Inn", "Winter", "Deluxe", "BB", "DBL", "200"],
        ["Hill Hotel", "Spring", "Deluxe", "BB", "DBL", "200"],
        ["Hill Hotel", "Winter", "Penthouse", "BB", "DBL", "200"],
        ["Hill Hotel", "Winter", "Deluxe", "BB", "DBL", "999"],
        ["Hill Hotel", "Winter", "Deluxe", "", "DBL", "200"],
        ["Hill Hotel", "Winter", "Deluxe", "BB", "DBL", "lots"],
        ["Twin Hotel", "Winter", "Deluxe", "BB", "DBL", "200"],
      ],
    });
    const r = await sync(tabs);
    expect(r.status).toBe("APPLIED");
    expect(r.diff.errors.map((e) => `${e.tab}:${e.row}`).sort()).toEqual(["Rates:3", "Rates:4", "Rates:5", "Rates:6", "Rates:7", "Rates:8", "Rates:9"].sort());
    expect(r.diff.errors.find((e) => e.row === 2)).toBeUndefined();
    expect(r.diff.errors.find((e) => e.row === 9)!.message).toContain("more than one property");
    expect(await getDb().select().from(t.roomRate)).toHaveLength(1);
  });

  it("keeps a rate when its row has an error instead of flagging it as gone", async () => {
    await sync(sheet());
    const broken = sheet();
    broken.Rates![1]![5] = "oops";
    const r = await sync(broken);
    expect(r.diff.entries.filter((e) => e.action === "flagged")).toEqual([]);
    expect(r.diff.errors).toHaveLength(1);
  });

  it("requires per-unit rooms to use occupancy UNIT", async () => {
    const tabs = sheet({
      Rooms: [["Hill Hotel", "Villa", "Villa", "UNIT", "8", "", "", ""]],
      Rates: [
        ["Hill Hotel", "Winter", "Villa", "BB", "DBL", "450"],
        ["Hill Hotel", "Winter", "Villa", "", "UNIT", "450"],
      ],
    });
    const r = await sync(tabs);
    expect(r.diff.errors).toEqual([expect.objectContaining({ row: 2, message: expect.stringContaining("priced per unit") })]);
    expect(await getDb().select().from(t.roomRate)).toHaveLength(1);
  });

  it("needs every hotel on the other tabs to be on the Hotels tab", async () => {
    const r = await sync(sheet({ Hotels: [] }));
    expect(r.diff.errors.some((e) => e.tab === "Periods" && e.message.includes("is not on the Hotels tab"))).toBe(true);
    expect(await getDb().select().from(t.ratePeriod)).toHaveLength(0);
  });

  it("loads the rates of a hotel marked DRAFT without quoting from them, and quotes once it is ACTIVE", async () => {
    const draft = sheet({ Hotels: [["Hill Hotel", "USD", "yes", "no", "DRAFT"]] });
    const r = await sync(draft);
    expect(r.status).toBe("APPLIED");
    expect(await getDb().select().from(t.roomRate)).toHaveLength(3);
    expect(await hillNow()).toMatchObject({ ratesConfirmed: false, rated: false });
    const [room] = await getDb().select().from(t.propertyRoom);
    expect(await priceRoom(room!.id, { checkIn: "2027-02-01", nights: 1, mealPlan: "BB", adults: 2 })).toMatchObject({ ok: false });

    const live = await sync(sheet());
    expect(live.diff.entries).toEqual([expect.objectContaining({ kind: "hotel", action: "changed", after: "rates confirmed" })]);
    expect(await hillNow()).toMatchObject({ ratesConfirmed: true, rated: true });
    expect((await priceRoom(room!.id, { checkIn: "2027-02-01", nights: 1, mealPlan: "BB", adults: 2 })).ok).toBe(true);
  });

  it("keeps a market's periods apart from the general ones, and lets them overlap them", async () => {
    await getDb().insert(t.nationality).values({ code: "RU", name: "Russian", feeClass: "FOREIGN", market: "RUSSIA_CIS" });
    const tabs = sheet();
    tabs.Periods!.push(["Hill Hotel", "Russia 2027", "2027-01-01", "2027-12-31", "russia_cis"]);
    tabs.Rates!.push(["Hill Hotel", "Russia 2027", "Deluxe", "BB", "DBL", "150"]);
    const r = await sync(tabs);
    expect(r.diff.errors).toEqual([]);
    const [room] = await getDb().select().from(t.propertyRoom);
    const stay = { checkIn: "2027-02-01", nights: 1, mealPlan: "BB", adults: 2 };
    expect((await priceRoom(room!.id, { ...stay, nationality: "RU" })).ok && (await priceRoom(room!.id, { ...stay, nationality: "RU" }))).toMatchObject({ total: { cents: 15000 }, terms: { market: "RUSSIA_CIS" } });
    expect(await priceRoom(room!.id, stay)).toMatchObject({ ok: true, total: { cents: 20000 } });

    // two periods of the same market may not overlap, and a period name is used once per hotel
    const bad = sheet();
    bad.Periods!.push(["Hill Hotel", "Winter again", "2027-03-01", "2027-03-31", ""], ["Hill Hotel", "Winter", "2027-06-01", "2027-06-30", ""]);
    const again = await sync(bad);
    expect(again.diff.errors.map((e) => e.message)).toEqual([expect.stringContaining("overlaps"), expect.stringContaining("listed twice")]);
  });

  it("never erases a room value set by hand when the sheet cell is blank", async () => {
    await sync(sheet());
    await getDb().update(t.propertyRoom).set({ maxAdults: 2, maxExtraBeds: 0 });
    const blank = sheet({ Rooms: [["Hill Hotel", "Deluxe", "", "", "", "", "", ""]] });
    const r = await sync(blank);
    expect(r.diff.entries.filter((e) => e.kind === "room")).toEqual([]);
    expect((await getDb().select().from(t.propertyRoom))[0]).toMatchObject({ maxAdults: 2, maxExtraBeds: 0, maxTotal: 4, pricingUnit: "ROOM" });
  });

  it("flags nothing from a sheet with no valid hotels", async () => {
    await sync(sheet());
    const empty = sheet({ Hotels: [], Periods: [], Rates: [], Rooms: [] });
    const r = await sync(empty);
    expect(r.diff.entries).toEqual([]);
    expect((await getDb().select().from(t.roomRate)).every((x) => x.missingSince === null)).toBe(true);
  });

  it("fails a run whose required tab is missing, changing nothing", async () => {
    const tabs = sheet();
    delete (tabs as Record<string, unknown>)["Rates"];
    const r = await sync(tabs);
    expect(r.status).toBe("FAILED");
    expect(r.message).toContain('"Rates" tab is missing');
    expect(await getDb().select().from(t.ratePeriod)).toHaveLength(0);
    expect(await hillNow()).toMatchObject({ ratesConfirmed: false });
  });

  it("reports changed supplements and disappeared lines without deleting them", async () => {
    await sync(sheet());
    const edited = sheet({ Supplements: [["Hill Hotel", "EXTRA_BED", "Additional bed", "35", "PER_NIGHT", "no", ""]], "Cancellation & stay": [] });
    const r = await sync(edited);
    expect(r.diff.entries.filter((e) => e.kind === "supplement")).toEqual([expect.objectContaining({ action: "changed" })]);
    expect(r.diff.entries.filter((e) => e.action === "flagged" && ["cancellation", "stay_rule"].includes(e.kind))).toHaveLength(2);
    expect((await getDb().select().from(t.rateSupplement))[0]!.amount).toBe("35.00");
    expect(await getDb().select().from(t.rateCancellationRule)).toHaveLength(1);
  });

  it("honours the nightly switch and the auto-apply setting", async () => {
    const skipped = await runRateSync({ actor: "system:cron", trigger: "CRON", source: memorySource(sheet()) });
    expect(skipped).toEqual({ skipped: true, reason: expect.stringContaining("switched off") });

    await saveSettings(ACTOR, [{ key: "ratesync.enabled", value: true, version: 0 }, { key: "ratesync.auto_apply", value: false, version: 0 }]);
    const preview = await runRateSync({ actor: "system:cron", trigger: "CRON", source: memorySource(sheet()) });
    expect(preview).toMatchObject({ skipped: false, status: "PREVIEW" });
    expect(await getDb().select().from(t.ratePeriod)).toHaveLength(0);
  });

  it("fails clearly without a sheet id", async () => {
    const r = await runRateSync({ actor: ACTOR, trigger: "MANUAL" });
    expect(r).toMatchObject({ skipped: false, status: "FAILED", message: expect.stringContaining("Sheet ID") });
  });
});
