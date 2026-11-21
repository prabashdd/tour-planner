import { and, eq, isNull } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "@/test/db";
import { auditLog, getDb } from "@/modules/shared/server";
import { saveSettings } from "@/modules/settings/server";
import { contractKey } from "../keys";
import { priceRoom } from "../hotels";
import * as t from "../schema";
import { memorySource } from "./google";
import type { RawTabs } from "./parse";
import { getSyncRun, listSyncRuns, runRateSync } from "./run";

const ACTOR = "11111111-1111-1111-1111-111111111111";

type Rows = Record<string, string[][]>;

const HEADERS = {
  Contracts: ["Hotel", "Contract", "Market", "Valid from", "Valid to", "Currency", "Tax included", "Service charge included", "Status"],
  Periods: ["Hotel", "Contract", "Period", "From", "To"],
  Rooms: ["Hotel", "Room", "Category", "Pricing unit", "Max total", "Max adults", "Max children", "Max extra beds"],
  Rates: ["Hotel", "Contract", "Period", "Room", "Meal plan", "Occupancy", "Amount"],
  Supplements: ["Hotel", "Contract", "Kind", "Label", "Amount", "Unit", "Compulsory", "Applies on"],
  "Child policy": ["Hotel", "Contract", "Applies to", "Age from", "Age to", "Bed arrangement", "Charge", "Percent"],
  "Cancellation & stay": ["Rule", "Hotel", "Contract", "Within days", "Penalty percent", "Penalty basis", "From", "To", "Min nights"],
} as const;

function sheet(rows: Partial<Rows> = {}): RawTabs {
  const base: Rows = {
    Contracts: [["Hill Hotel", "General 2027", "", "2027-01-01", "2027-12-31", "USD", "yes", "no", ""]],
    Periods: [
      ["Hill Hotel", "General 2027", "Winter", "2027-01-01", "2027-04-30"],
      ["Hill Hotel", "General 2027", "Summer", "2027-05-01", "2027-12-31"],
    ],
    Rooms: [["Hill Hotel", "Deluxe", "Deluxe", "", "4", "3", "2", "1"]],
    Rates: [
      ["Hill Hotel", "General 2027", "Winter", "Deluxe", "BB", "DBL", "200"],
      ["Hill Hotel", "General 2027", "Winter", "Deluxe", "BB", "SGL", "150"],
      ["Hill Hotel", "General 2027", "Summer", "Deluxe", "BB", "DBL", "170"],
    ],
    Supplements: [["Hill Hotel", "General 2027", "EXTRA_BED", "Additional bed", "30", "PER_NIGHT", "no", ""]],
    "Child policy": [["Hill Hotel", "General 2027", "ACCOMMODATION", "2", "12", "SHARING", "PERCENT", "50"]],
    "Cancellation & stay": [
      ["CANCELLATION", "Hill Hotel", "General 2027", "21", "100", "WHOLE_STAY", "", "", ""],
      ["MIN_STAY", "Hill Hotel", "General 2027", "", "", "", "2027-12-23", "2027-12-31", "3"],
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
beforeEach(async () => {
  await resetDatabase();
  const db = getDb();
  const [d] = await db.insert(t.destination).values({ name: "Kandy" }).returning();
  [hill] = await db.insert(t.property).values({ name: "Hill Hotel", destinationId: d!.id, code: "HILL", babyCot: "COMPLIMENTARY" }).returning() as [typeof hill];
  await db.insert(t.property).values([
    { name: "Twin Hotel", destinationId: d!.id },
    { name: "twin  hotel", destinationId: d!.id },
  ]);
  await db.insert(t.season).values({ code: "STANDARD", name: "Standard" });
});

describe("rate sync", () => {
  it("previews without writing anything", async () => {
    const r = await sync(sheet(), { apply: false });
    expect(r.status).toBe("PREVIEW");
    expect(r.counts).toMatchObject({ "contract.new": 1, "period.new": 2, "room.new": 1, "rate.new": 3, "supplement.new": 1, errors: 0 });
    expect(await getDb().select().from(t.rateContract)).toHaveLength(0);
    expect(await getDb().select().from(t.propertyRoom)).toHaveLength(0);
  });

  it("applies a clean sheet and the hotel can then be priced", async () => {
    const r = await sync(sheet());
    expect(r.status).toBe("APPLIED");
    expect(r.diff.errors).toEqual([]);
    const [c] = await getDb().select().from(t.rateContract);
    expect(c).toMatchObject({ source: "SHEET", status: "ACTIVE", taxIncluded: true, serviceChargeIncluded: false, externalKey: contractKey("Hill Hotel", "General 2027") });
    expect((await getDb().select().from(t.property).where(eq(t.property.id, hill.id)))[0]!.rated).toBe(true);
    expect(await getDb().select().from(t.rateCancellationRule)).toHaveLength(1);
    expect(await getDb().select().from(t.rateStayRule)).toHaveLength(1);

    const [room] = await getDb().select().from(t.propertyRoom);
    const price = await priceRoom(room!.id, { checkIn: "2027-04-29", nights: 3, mealPlan: "BB", adults: 2, childAges: [8] });
    expect(price.ok).toBe(true);
    if (price.ok) {
      // 2 winter nights at 200 + 1 summer night at 170, plus a child at 50% of half the double rate
      expect(price.total.cents).toBe((200 * 2 + 170 + 100 * 2 * 0.5 + 85 * 0.5) * 100);
      expect(price.contract).toMatchObject({ taxIncluded: true, serviceChargeIncluded: false });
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
    changed.Rates![1]![6] = "210";
    const r = await sync(changed);
    expect(r.diff.entries).toEqual([expect.objectContaining({ kind: "rate", action: "changed", before: "USD 200.00", after: "USD 210.00" })]);
    const rows = await getDb().select().from(t.roomRate).where(eq(t.roomRate.occupancy, "DBL"));
    expect(rows).toHaveLength(3);
    expect(rows.filter((x) => x.supersededAt !== null)).toHaveLength(1);
    const [room] = await getDb().select().from(t.propertyRoom);
    const price = await priceRoom(room!.id, { checkIn: "2027-02-01", nights: 1, mealPlan: "BB", adults: 2 });
    expect(price.ok && price.total.cents).toBe(21000);
  });

  it("only flags rates and contracts that disappear, and restores them when they return", async () => {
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

    // The whole contract leaves the sheet (another hotel's contract stays): flagged, still ACTIVE
    const other = sheet({
      Contracts: [["Hill Hotel", "Other 2027", "", "2027-01-01", "2027-12-31", "USD", "", "", ""]],
      Periods: [["Hill Hotel", "Other 2027", "All", "2027-01-01", "2027-12-31"]],
      Rates: [["Hill Hotel", "Other 2027", "All", "Deluxe", "BB", "DBL", "99"]],
    });
    const gone = await sync(other);
    expect(gone.diff.entries.some((e) => e.kind === "contract" && e.action === "flagged" && e.contract === "General 2027")).toBe(true);
    const [general] = await getDb().select().from(t.rateContract).where(eq(t.rateContract.name, "General 2027"));
    expect(general).toMatchObject({ status: "ACTIVE" });
    expect(general!.missingSince).not.toBeNull();
  });

  it("reports bad rows by sheet row, skips them, and applies the rest", async () => {
    const tabs = sheet({
      Rates: [
        ["Hill Hotel", "General 2027", "Winter", "Deluxe", "BB", "DBL", "200"],
        ["Nowhere Inn", "General 2027", "Winter", "Deluxe", "BB", "DBL", "200"],
        ["Hill Hotel", "General 2027", "Spring", "Deluxe", "BB", "DBL", "200"],
        ["Hill Hotel", "General 2027", "Winter", "Penthouse", "BB", "DBL", "200"],
        ["Hill Hotel", "General 2027", "Winter", "Deluxe", "BB", "DBL", "999"],
        ["Hill Hotel", "General 2027", "Winter", "Deluxe", "", "DBL", "200"],
        ["Hill Hotel", "General 2027", "Winter", "Deluxe", "BB", "DBL", "lots"],
        ["Twin Hotel", "General 2027", "Winter", "Deluxe", "BB", "DBL", "200"],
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
    broken.Rates![1]![6] = "oops";
    const r = await sync(broken);
    expect(r.diff.entries.filter((e) => e.action === "flagged")).toEqual([]);
    expect(r.diff.errors).toHaveLength(1);
  });

  it("requires per-unit rooms to use occupancy UNIT", async () => {
    const tabs = sheet({
      Rooms: [["Hill Hotel", "Villa", "Villa", "UNIT", "8", "", "", ""]],
      Rates: [
        ["Hill Hotel", "General 2027", "Winter", "Villa", "BB", "DBL", "450"],
        ["Hill Hotel", "General 2027", "Winter", "Villa", "", "UNIT", "450"],
      ],
    });
    const r = await sync(tabs);
    expect(r.diff.errors).toEqual([expect.objectContaining({ row: 2, message: expect.stringContaining("priced per unit") })]);
    expect(await getDb().select().from(t.roomRate)).toHaveLength(1);
  });

  it("adopts a legacy contract with the same key, and leaves other legacy contracts alone", async () => {
    const db = getDb();
    const [legacy] = await db
      .insert(t.rateContract)
      .values({ propertyId: hill.id, externalKey: contractKey("Hill Hotel", "General 2027"), name: "General 2027", status: "DRAFT", source: "LEGACY", currency: "USD" })
      .returning();
    const [untouched] = await db
      .insert(t.rateContract)
      .values({ propertyId: hill.id, externalKey: contractKey("Hill Hotel", "Old offer"), name: "Old offer", status: "DRAFT", source: "LEGACY", currency: "USD" })
      .returning();
    const r = await sync(sheet());
    expect(r.diff.entries.some((e) => e.kind === "contract" && e.action === "changed" && e.after!.includes("now managed by the sheet"))).toBe(true);
    const rows = await db.select().from(t.rateContract);
    expect(rows.find((c) => c.id === legacy!.id)).toMatchObject({ source: "SHEET", status: "ACTIVE" });
    expect(rows.find((c) => c.id === untouched!.id)).toMatchObject({ source: "LEGACY", status: "DRAFT", missingSince: null });
  });

  it("never erases a room value set by hand when the sheet cell is blank", async () => {
    await sync(sheet());
    await getDb().update(t.propertyRoom).set({ maxAdults: 2, maxExtraBeds: 0 });
    const blank = sheet({ Rooms: [["Hill Hotel", "Deluxe", "", "", "", "", "", ""]] });
    const r = await sync(blank);
    expect(r.diff.entries.filter((e) => e.kind === "room")).toEqual([]);
    expect((await getDb().select().from(t.propertyRoom))[0]).toMatchObject({ maxAdults: 2, maxExtraBeds: 0, maxTotal: 4, pricingUnit: "ROOM" });
  });

  it("flags nothing from a sheet with no valid contracts", async () => {
    await sync(sheet());
    const empty = sheet({ Contracts: [], Periods: [], Rates: [], Rooms: [] });
    const r = await sync(empty);
    expect(r.diff.entries).toEqual([]);
    expect((await getDb().select().from(t.rateContract))[0]!.missingSince).toBeNull();
  });

  it("fails a run whose required tab is missing, changing nothing", async () => {
    const tabs = sheet();
    delete (tabs as Record<string, unknown>)["Rates"];
    const r = await sync(tabs);
    expect(r.status).toBe("FAILED");
    expect(r.message).toContain('"Rates" tab is missing');
    expect(await getDb().select().from(t.rateContract)).toHaveLength(0);
  });

  it("reports changed supplements and disappeared lines without deleting them", async () => {
    await sync(sheet());
    const edited = sheet({ Supplements: [["Hill Hotel", "General 2027", "EXTRA_BED", "Additional bed", "35", "PER_NIGHT", "no", ""]], "Cancellation & stay": [] });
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
    expect(await getDb().select().from(t.rateContract)).toHaveLength(0);
  });

  it("fails clearly without a sheet id", async () => {
    const r = await runRateSync({ actor: ACTOR, trigger: "MANUAL" });
    expect(r).toMatchObject({ skipped: false, status: "FAILED", message: expect.stringContaining("Sheet ID") });
  });
});
