import { describe, expect, it } from "vitest";
import { parseSheet, type RawTabs } from "./parse";
import { expandWide, parseRateSheet, remapErrors } from "./wide";

/** The matrix layout of the rate sheet (ADR 0078): one row per hotel, period and room, a column for each meal plan and occupancy. */
const RATES_HEAD = ["Hotel", "Period", "Room", "BB Single", "BB Double", "BB Triple", "HB Double", "Whole unit", "Note", "Check"];

const base = (): RawTabs => ({
  Hotels: [
    ["Hotel", "Currency", "Tax included", "Service charge included", "Terms", "Status"],
    ["# Example: Riff Hikkaduwa", "USD", "yes", "yes", "", "ACTIVE"],
    ["Hill Hotel", "USD", "yes", "no", "Net", "ACTIVE"],
  ],
  Periods: [["Hotel", "Period", "From", "To", "Market"], ["Hill Hotel", "Winter", "2027-01-01", "2027-04-30", ""]],
  Rooms: [["Hotel", "Room", "Category", "Pricing unit"], ["Hill Hotel", "Deluxe", "Deluxe", "ROOM"], ["Hill Hotel", "Villa", "Villa", "UNIT"]],
  Rates: [
    RATES_HEAD,
    ["# Example: Riff Hikkaduwa", "Winter", "Deluxe", "150", "180", "", "", "", "", ""],
    ["Hill Hotel", "Winter", "Deluxe", "110", "120", "", "150", "", "peak", "✔"],
    ["", "", "", "", "", "", "", "", "", ""],
    ["Hill Hotel", "Winter", "Villa", "", "", "", "", "500", "", "✔"],
  ],
});

describe("expandWide: the Rates matrix", () => {
  it("turns each filled cell into one rate, skips blanks, examples and the check column, and says which cell it came from", () => {
    const p = parseRateSheet(base());
    expect(p.errors).toEqual([]);
    expect(p.rates.map((r) => [r.room, r.mealPlan, r.occupancy, r.cents, r.note])).toEqual([
      ["Deluxe", "BB", "SGL", 11000, "peak"],
      ["Deluxe", "BB", "DBL", 12000, "peak"],
      ["Deluxe", "HB", "DBL", 15000, "peak"],
      ["Villa", null, "UNIT", 50000, null],
    ]);
    expect(p.tabsPresent).toEqual(["Hotels", "Periods", "Rooms", "Rates"]);
  });

  it("reports a bad amount against the sheet's own row and column, and still counts that rate as present", () => {
    const tabs = base();
    tabs.Rates![2] = ["Hill Hotel", "Winter", "Deluxe", "110", "abc", "", "", "", "", ""];
    const p = parseRateSheet(tabs);
    expect(p.errors).toEqual([{ tab: "Rates", row: 3, message: expect.stringMatching(/^BB Double: "abc" is not an amount/) }]);
    expect(p.brokenRates).toEqual([expect.objectContaining({ hotel: "Hill Hotel", room: "Deluxe", mealPlan: "BB", occupancy: "DBL" })]);
    expect(p.rates.map((r) => `${r.mealPlan}${r.occupancy}`)).toContain("BBSGL");
  });

  it("reports a row that has prices but no hotel, period or room", () => {
    const tabs = base();
    tabs.Rates![3] = ["", "Winter", "Deluxe", "99", "", "", "", "", "", ""];
    const p = parseRateSheet(tabs);
    expect(p.errors).toEqual([{ tab: "Rates", row: 4, message: expect.stringContaining('"Hotel" is empty') }]);
  });

  it("reads the other meal plan names (EP, CP, MAP, AP) and any order of columns", () => {
    const tabs = base();
    tabs.Rates = [["Room", "AP Triple", "Period", "EP Single", "Hotel"], ["Deluxe", "300", "Winter", "90", "Hill Hotel"]];
    const p = parseRateSheet(tabs);
    expect(p.rates.map((r) => [r.mealPlan, r.occupancy, r.cents])).toEqual([["FB", "TPL", 30000], ["RO", "SGL", 9000]]);
  });

  it("leaves the long layout alone: the same tabs come back unchanged and parse as before", () => {
    const tabs = base();
    tabs.Rates = [["Hotel", "Period", "Room", "Meal plan", "Occupancy", "Amount"], ["Hill Hotel", "Winter", "Deluxe", "BB", "DBL", "120"]];
    const expanded = expandWide(tabs);
    expect(expanded.tabs).toEqual(tabs);
    expect(expanded.origin.size).toBe(0);
    expect(parseRateSheet(tabs).rates).toEqual(parseSheet(tabs).rates);
  });

  it("a rate row with no prices at all adds nothing, and the same rate on two rows is left to the planner to refuse", () => {
    const tabs = base();
    tabs.Rates = [RATES_HEAD, ["Hill Hotel", "Winter", "Deluxe", "", "", "", "", "", "", ""], ["Hill Hotel", "Winter", "Deluxe", "", "100", "", "", "", "", ""], ["Hill Hotel", "Winter", "Deluxe", "", "100", "", "", "", "", ""]];
    const p = parseRateSheet(tabs);
    expect(p.rates).toHaveLength(2);
    expect(p.rates.map((r) => r.row)).toEqual([2, 3]); // the generated long rows sit under their own header; their origin says rows 3 and 4 of the sheet
    expect([...p.origin.values()].map((o) => o.row)).toEqual([3, 4]);
  });
});

describe("expandWide: the extra columns on the Hotels tab", () => {
  const hotels = (extra: string[], row: string[]): RawTabs => ({
    ...base(),
    Hotels: [["Hotel", "Currency", "Tax included", "Service charge included", "Terms", "Status", ...extra], ["# Example", "USD", "", "", "", "", ...extra.map(() => "9")], ["Hill Hotel", "USD", "yes", "no", "", "ACTIVE", ...row]],
  });

  it("turns the extra bed and baby cot prices into supplements", () => {
    const p = parseRateSheet(hotels(["Extra bed", "Baby cot"], ["35", ""]));
    expect(p.errors).toEqual([]);
    expect(p.supplements).toEqual([expect.objectContaining({ hotel: "Hill Hotel", kind: "EXTRA_BED", cents: 3500, unit: "PER_NIGHT", compulsory: false })]);
    expect(p.tabsPresent).toContain("Supplements");
  });

  it("turns a child band into a rule for sharing and one for an extra bed: FREE, a percent or an amount", () => {
    const head = ["Child 1 from age", "Child 1 under age", "Child 1 sharing", "Child 1 extra bed", "Child 2 from age", "Child 2 under age", "Child 2 sharing", "Child 2 extra bed"];
    const p = parseRateSheet(hotels(head, ["2", "5", "free", "", "5", "12", "50%", "$25"]));
    expect(p.errors).toEqual([]);
    expect(p.childPolicy.map((c) => [c.ageFrom, c.ageTo, c.bed, c.charge, c.percent, c.cents, c.appliesTo])).toEqual([
      [2, 5, "SHARING", "FREE", null, null, "ACCOMMODATION"],
      [5, 12, "SHARING", "PERCENT", 50, null, "ACCOMMODATION"],
      [5, 12, "EXTRA_BED", "FIXED", null, 2500, "ACCOMMODATION"],
    ]);
  });

  it("turns the cancellation and minimum-stay columns into rules", () => {
    const head = ["Cancel days", "Cancel penalty %", "Cancel basis", "Min stay from", "Min stay to", "Min nights"];
    const p = parseRateSheet(hotels(head, ["21", "100", "", "2027-12-23", "2028-01-10", "5"]));
    expect(p.errors).toEqual([]);
    expect(p.cancellations).toEqual([expect.objectContaining({ withinDays: 21, penaltyPercent: 100, basis: "WHOLE_STAY", period: null })]);
    expect(p.stayRules).toEqual([expect.objectContaining({ from: "2027-12-23", to: "2028-01-10", minNights: 5 })]);
  });

  it("says what is missing, against the Hotels row and column", () => {
    const head = ["Child 1 from age", "Child 1 under age", "Child 1 sharing", "Child 1 extra bed", "Cancel days", "Cancel penalty %", "Min stay from", "Min stay to", "Min nights", "Extra bed"];
    const p = parseRateSheet(hotels(head, ["5", "", "50%", "", "21", "", "2027-12-23", "", "", "lots"]));
    expect(p.errors.map((e) => [e.tab, e.row, e.message.split(":")[0]]).sort()).toEqual([
      ["Hotels", 3, "Cancellation"],
      ["Hotels", 3, "Child 1"],
      ["Hotels", 3, "Extra bed"],
      ["Hotels", 3, "Minimum stay"],
    ]);
  });

  it("adds to the rows the long tabs already have, in their own columns, and maps a clash back to the Hotels row", () => {
    const tabs = hotels(["Extra bed"], ["35"]);
    tabs.Supplements = [["Notes", "Amount", "Unit", "Kind", "Hotel"], ["", "100", "PER_PERSON", "GALA_DINNER", "Hill Hotel"]];
    const p = parseRateSheet(tabs);
    expect(p.errors).toEqual([]);
    expect(p.supplements.map((s) => [s.kind, s.cents])).toEqual([["GALA_DINNER", 10000], ["EXTRA_BED", 3500]]);
    // the planner's complaint about the generated row names the Hotels row, not the Supplements row it was added as
    const second = [...p.origin.entries()].find(([k]) => k.startsWith("Supplements|"))!;
    expect(remapErrors(p.origin, [{ tab: "Supplements", row: Number(second[0].split("|")[1]), message: "This line is listed twice for the hotel." }])).toEqual([{ tab: "Hotels", row: 3, message: "This line is listed twice for the hotel." }]);
  });

  it("without the extra columns, the long tabs are not created and are not treated as present", () => {
    const p = parseRateSheet(base());
    expect(p.tabsPresent).not.toContain("Supplements");
    expect(p.tabsPresent).not.toContain("Child policy");
  });
});

describe("remapErrors", () => {
  it("says an error from several cells of one row once, and leaves other tabs' errors alone", () => {
    const { origin } = expandWide({ ...base(), Rates: [RATES_HEAD, ["Hill Hotel", "Nope", "Deluxe", "1", "2", "3", "", "", "", ""]] });
    const same = (row: number) => ({ tab: "Rates", row, message: 'Period "Nope" is not on the Periods tab for this hotel.' });
    expect(remapErrors(origin, [same(2), same(3), same(4), { tab: "Rooms", row: 4, message: "x" }])).toEqual([{ tab: "Rates", row: 2, message: same(2).message }, { tab: "Rooms", row: 4, message: "x" }]);
  });
});
