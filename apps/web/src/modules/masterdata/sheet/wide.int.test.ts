import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "@/test/db";
import { readWorkbookTabs, rowsFor, TEMPLATE_V2 } from "@/test/rate-sheet";
import { getDb } from "@/modules/shared/server";
import { priceRoom } from "../hotels";
import * as t from "../schema";
import { memorySource } from "./google";
import type { RawTabs } from "./parse";
import { getSyncRun, runRateSync } from "./run";

/**
 * The rate sheet in its easy layout (ADR 0078), through the whole sync: the shipped workbook's own headers, a filled sheet made from them, the parser, the
 * planner, the applier and the database. The same hotel and numbers as sync.int.test.ts, so the two layouts must give the same result.
 */
const ACTOR = "11111111-1111-1111-1111-111111111111";

let template: RawTabs;
beforeAll(async () => {
  template = await readWorkbookTabs(TEMPLATE_V2);
});

function sheet(edit: (rows: Record<string, Record<string, string>[]>) => void = () => {}): RawTabs {
  const rows: Record<string, Record<string, string>[]> = {
    Hotels: [
      {
        Hotel: "Hill Hotel", Currency: "USD", "Tax included": "yes", "Service charge included": "no", Status: "ACTIVE",
        "Extra bed": "30", "Child 1 from age": "2", "Child 1 under age": "12", "Child 1 sharing": "50%",
        "Cancel days": "21", "Cancel penalty %": "100", "Min stay from": "2027-12-23", "Min stay to": "2027-12-31", "Min nights": "3",
      },
    ],
    Periods: [
      { Hotel: "Hill Hotel", Period: "Winter", From: "2027-01-01", To: "2027-04-30" },
      { Hotel: "Hill Hotel", Period: "Summer", From: "2027-05-01", To: "2027-12-31" },
    ],
    Rooms: [{ Hotel: "Hill Hotel", Room: "Deluxe", Category: "Deluxe", Units: "4", "Max guests": "4", "Max adults": "3", "Max children": "2", "Max extra beds": "1" }],
    Rates: [
      { Hotel: "Hill Hotel", Period: "Winter", Room: "Deluxe", "BB Single": "150.00", "BB Double": "200.00" },
      { Hotel: "Hill Hotel", Period: "Summer", Room: "Deluxe", "BB Double": "170.00" },
    ],
  };
  edit(rows);
  const tabs: RawTabs = { ...template };
  for (const [tab, list] of Object.entries(rows)) tabs[tab] = rowsFor(template, tab, list);
  return tabs;
}

async function sync(tabs: RawTabs, options: { apply?: boolean } = {}) {
  const outcome = await runRateSync({ actor: ACTOR, trigger: "MANUAL", source: memorySource(tabs), apply: options.apply });
  if (outcome.skipped) throw new Error(`skipped: ${outcome.reason}`);
  const run = await getSyncRun(outcome.runId);
  return { ...outcome, diff: run!.diff! };
}

let hill: typeof t.property.$inferSelect;
beforeEach(async () => {
  await resetDatabase();
  const db = getDb();
  const [d] = await db.insert(t.destination).values({ name: "Kandy" }).returning();
  [hill] = (await db.insert(t.property).values({ name: "Hill Hotel", destinationId: d!.id, code: "HILL", babyCot: "COMPLIMENTARY" }).returning()) as [typeof hill];
  await db.insert(t.season).values({ code: "STANDARD", name: "Standard" });
});

describe("the easy rate sheet through the sync", () => {
  it("applies everything: rates from the matrix, and the terms from the Hotels columns", async () => {
    const r = await sync(sheet());
    expect(r.status).toBe("APPLIED");
    expect(r.diff.errors).toEqual([]);
    expect(r.counts).toMatchObject({ "period.new": 2, "room.new": 1, "rate.new": 3, "supplement.new": 1, "child_policy.new": 1, "cancellation.new": 1, "stay_rule.new": 1, errors: 0 });
    const db = getDb();
    expect((await db.select().from(t.property).where(eq(t.property.id, hill.id)))[0]).toMatchObject({ rateCurrency: "USD", rateTaxIncluded: true, rateServiceChargeIncluded: false, ratesConfirmed: true });
    expect(await db.select().from(t.roomRate)).toHaveLength(3);

    // the same price as the classic layout gives for the same hotel (sync.int.test.ts)
    const [room] = await db.select().from(t.propertyRoom);
    const price = await priceRoom(room!.id, { checkIn: "2027-04-29", nights: 3, mealPlan: "BB", adults: 2, childAges: [8] });
    expect(price.ok).toBe(true);
    if (price.ok) expect(price.total.cents).toBe((200 * 2 + 170 + 100 * 2 * 0.5 + 85 * 0.5) * 100);
  });

  it("changes nothing on a second identical run", async () => {
    await sync(sheet());
    const again = await sync(sheet());
    expect(again.diff.entries).toEqual([]);
    expect(again.diff.errors).toEqual([]);
    expect(await getDb().select().from(t.roomRate)).toHaveLength(3);
  });

  it("a changed cell closes the old rate and opens a new one; a blanked cell is only flagged", async () => {
    await sync(sheet());
    const changed = await sync(sheet((rows) => (rows.Rates![0]!["BB Double"] = "210.00")));
    expect(changed.diff.entries).toEqual([expect.objectContaining({ kind: "rate", action: "changed", before: "USD 200.00", after: "USD 210.00" })]);

    const blanked = await sync(sheet((rows) => {
      rows.Rates![0]!["BB Double"] = "210.00";
      delete rows.Rates![0]!["BB Single"];
    }));
    expect(blanked.diff.entries).toEqual([expect.objectContaining({ kind: "rate", action: "flagged", before: "USD 150.00" })]);
    const open = (await getDb().select().from(t.roomRate)).filter((x) => x.supersededAt === null);
    expect(open).toHaveLength(3); // the flagged rate is still there
  });

  it("reports a bad cell against the sheet's own row and column, and still applies the rest", async () => {
    const r = await sync(sheet((rows) => (rows.Rates![1]!["BB Double"] = "lots")));
    expect(r.diff.errors).toEqual([{ tab: "Rates", row: 4, message: expect.stringMatching(/^BB Double: "lots" is not an amount/) }]);
    expect(await getDb().select().from(t.roomRate)).toHaveLength(2); // the two good winter rates went in
  });

  it("says a period typo once per row, on the Rates row the person typed", async () => {
    const r = await sync(sheet((rows) => {
      rows.Rates![0]!.Period = "Wintr";
      rows.Rates![0]!["HB Double"] = "230.00";
    }));
    // the Rates tab has the grey example on row 2, so the first data row is row 3
    expect(r.diff.errors).toEqual([{ tab: "Rates", row: 3, message: expect.stringContaining('Period "Wintr" is not on the Periods tab') }]);
    expect(r.counts).toMatchObject({ errors: 1 });
  });

  it("names the Hotels row and column for a child band with no charge, and applies the other hotel terms", async () => {
    const r = await sync(sheet((rows) => {
      rows.Hotels![0]!["Child 1 sharing"] = "";
      rows.Hotels![0]!["Child 1 extra bed"] = "";
    }));
    expect(r.diff.errors).toEqual([{ tab: "Hotels", row: 3, message: expect.stringMatching(/^Child 1: give the charge/) }]);
    expect(await getDb().select().from(t.rateCancellationRule)).toHaveLength(1);
    expect(await getDb().select().from(t.roomRate)).toHaveLength(3);
  });

  it("works with a whole-unit villa: the Whole unit column, no meal plan", async () => {
    const r = await sync(sheet((rows) => {
      rows.Rooms!.push({ Hotel: "Hill Hotel", Room: "Hill Villa", Category: "Villa", "Pricing unit": "UNIT" });
      rows.Rates!.push({ Hotel: "Hill Hotel", Period: "Winter", Room: "Hill Villa", "Whole unit": "500" });
    }));
    expect(r.diff.errors).toEqual([]);
    const rates = await getDb().select().from(t.roomRate);
    expect(rates.find((x) => x.occupancy === "UNIT")).toMatchObject({ mealPlan: null, amount: "500.00" });
  });
});
