import { generateKeyPairSync, createVerify } from "node:crypto";
import { describe, expect, it } from "vitest";
import { parseBool, parseDate, parseMoney } from "./cells";
import { signAssertion } from "./google";
import { parseSheet, type RawTabs } from "./parse";

describe("cells", () => {
  it("reads dates in the formats staff type", () => {
    expect(parseDate("2027-01-31")).toBe("2027-01-31");
    expect(parseDate("31/01/2027")).toBe("2027-01-31");
    expect(parseDate("1.2.2027")).toBe("2027-02-01");
    expect(parseDate("23 Dec 2026")).toBe("2026-12-23");
    expect(parseDate("23-December-2026")).toBe("2026-12-23");
    expect(() => parseDate("31/02/2027")).toThrow(/not a real date/);
    expect(() => parseDate("next week")).toThrow(/not a date/);
  });

  it("reads yes/no and money", () => {
    expect(parseBool("Yes")).toBe(true);
    expect(parseBool("no")).toBe(false);
    expect(() => parseBool("maybe")).toThrow();
    expect(parseMoney("$1,250.5")).toBe(125050);
    expect(parseMoney("LKR 4,500")).toBe(450000);
    expect(() => parseMoney("12.345")).toThrow();
  });
});

const header = (...names: string[]) => names;

describe("parseSheet", () => {
  const tabs: RawTabs = {
    Hotels: [
      header("Hotel", "Currency", "Tax included", "Service charge included", "Status", "Checked", "Comment"),
      ["# Example: Some Hotel", "USD", "yes", "no", "ACTIVE", "", ""],
      ["Hill Hotel", "usd", "yes", "", "", "x", "looked at"],
      ["", "", "", "", "", "", ""],
      ["Hill Hotel", "EUR", "", "", "", "", ""],
    ],
    Periods: [header("Hotel", "Period", "From", "To", "Market"), ["Hill Hotel", "Winter", "1/1/2027", "30/4/2027", "russia cis"]],
    Rooms: [header("Hotel", "Room", "Pricing unit", "Max adults"), ["Hill Hotel", "Deluxe", "", "3"]],
    Rates: [header("Hotel", "Period", "Room", "Meal plan", "Occupancy", "Amount"), ["Hill Hotel", "Winter", "Deluxe", "bb", "dbl", "$120.00"]],
  };

  it("reads rows, ignores examples, blank rows and extra columns, and reports bad cells by row", () => {
    const p = parseSheet(tabs);
    expect(p.hotels).toHaveLength(1);
    expect(p.hotels[0]).toMatchObject({ hotel: "Hill Hotel", currency: "USD", taxIncluded: true, serviceChargeIncluded: null, status: "ACTIVE", row: 3 });
    expect(p.errors).toEqual([{ tab: "Hotels", row: 5, message: expect.stringContaining("Currency") }]);
    expect(p.periods[0]).toMatchObject({ label: "Winter", from: "2027-01-01", to: "2027-04-30", market: "RUSSIA_CIS" }); // a market is read in capitals, spaces become _
    expect(p.rates[0]).toMatchObject({ mealPlan: "BB", occupancy: "DBL", cents: 12000, row: 2 });
    expect(p.rooms[0]).toMatchObject({ pricingUnit: null, maxAdults: 3 });
    expect(p.tabsPresent).toEqual(["Hotels", "Periods", "Rooms", "Rates"]);
  });

  it("reads UAI and the other names for the meal plans (EP, CP, MAP, AP), and refuses what is not a code", () => {
    const rate = (plan: string) => [header("Hotel", "Period", "Room", "Meal plan", "Occupancy", "Amount"), ["Hill Hotel", "Winter", "Deluxe", plan, "dbl", "100"]];
    const plans = (plan: string) => parseSheet({ ...tabs, Rates: rate(plan) }).rates.map((r) => r.mealPlan);
    expect(plans("uai")).toEqual(["UAI"]);
    expect(["EP", "cp", "MAP", "ap"].map((p) => plans(p)[0])).toEqual(["RO", "BB", "HB", "FB"]);
    expect(parseSheet({ ...tabs, Rates: rate("Bed and Breakfast") }).errors.some((e) => e.tab === "Rates" && e.message.includes("meal plan code"))).toBe(true);
  });

  it("matches tab names loosely and reports missing required tabs and columns", () => {
    const loose = parseSheet({ " hotels ": tabs.Hotels!, PERIODS: tabs.Periods!, rooms: tabs.Rooms!, RATES: tabs.Rates! });
    expect(loose.hotels).toHaveLength(1);
    const missing = parseSheet({ Hotels: tabs.Hotels! });
    expect(missing.errors.filter((e) => e.row === 0).map((e) => e.tab)).toEqual(["Periods", "Rooms", "Rates"]);
    const noColumn = parseSheet({ ...tabs, Rates: [header("Hotel"), ["a"]] });
    expect(noColumn.errors.some((e) => e.tab === "Rates" && e.message.includes("missing from the header"))).toBe(true);
  });

  it("checks the child policy and rules for what they need", () => {
    const p = parseSheet({
      ...tabs,
      "Child policy": [
        header("Hotel", "Applies to", "Age from", "Age to", "Charge", "Percent", "Amount"),
        ["Hill Hotel", "accommodation", "5", "12", "percent", "", ""],
        ["Hill Hotel", "accommodation", "5", "12", "percent", "50", ""],
        ["Hill Hotel", "meals", "12", "5", "free", "", ""],
      ],
      "Cancellation & stay": [
        header("Rule", "Hotel", "Within days", "Penalty percent", "From", "To", "Min nights"),
        ["cancellation", "Hill Hotel", "21", "100", "", "", ""],
        ["min stay", "Hill Hotel", "", "", "2027-12-23", "2028-01-10", "5"],
        ["cancellation", "Hill Hotel", "", "", "", "", ""],
      ],
    });
    expect(p.childPolicy).toHaveLength(1);
    expect(p.cancellations).toHaveLength(1);
    expect(p.stayRules).toHaveLength(1);
    expect(p.errors.map((e) => e.row).sort()).toEqual([2, 4, 4, 5]); // 5 = the bad Hotels row carried over from the shared fixture
  });
});

describe("signAssertion", () => {
  it("produces a verifiable RS256 JWT with the readonly scope", () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const jwt = signAssertion("svc@project.iam.gserviceaccount.com", pem, 1_700_000_000);
    const [h, c, s] = jwt.split(".");
    expect(JSON.parse(Buffer.from(h!, "base64url").toString())).toEqual({ alg: "RS256", typ: "JWT" });
    const claims = JSON.parse(Buffer.from(c!, "base64url").toString());
    expect(claims).toMatchObject({ iss: "svc@project.iam.gserviceaccount.com", scope: "https://www.googleapis.com/auth/spreadsheets.readonly", iat: 1_700_000_000 });
    expect(createVerify("RSA-SHA256").update(`${h}.${c}`).verify(publicKey, Buffer.from(s!, "base64url"))).toBe(true);
  });
});
