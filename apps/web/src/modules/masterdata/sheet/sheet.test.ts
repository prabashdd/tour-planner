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
    Contracts: [
      header("Hotel", "Contract", "Market", "Valid from", "Valid to", "Currency", "Tax included", "Service charge included", "Checked", "Comment"),
      ["# Example: Some Hotel", "Contract 2027", "", "2027-01-01", "2027-12-31", "USD", "yes", "no", "", ""],
      ["Hill Hotel", "General 2027", "", "2027-01-01", "2027-12-31", "usd", "yes", "", "x", "looked at"],
      ["", "", "", "", "", "", "", "", "", ""],
      ["Hill Hotel", "Bad dates", "", "01-31-2027", "2027-12-31", "USD", "", "", "", ""],
    ],
    Periods: [header("Hotel", "Contract", "Period", "From", "To"), ["Hill Hotel", "General 2027", "Winter", "1/1/2027", "30/4/2027"]],
    Rooms: [header("Hotel", "Room", "Pricing unit", "Max adults"), ["Hill Hotel", "Deluxe", "", "3"]],
    Rates: [header("Hotel", "Contract", "Period", "Room", "Meal plan", "Occupancy", "Amount"), ["Hill Hotel", "General 2027", "Winter", "Deluxe", "bb", "dbl", "$120.00"]],
  };

  it("reads rows, ignores examples, blank rows and extra columns, and reports bad cells by row", () => {
    const p = parseSheet(tabs);
    expect(p.contracts).toHaveLength(1);
    expect(p.contracts[0]).toMatchObject({ hotel: "Hill Hotel", currency: "USD", taxIncluded: true, serviceChargeIncluded: null, status: "ACTIVE", row: 3 });
    expect(p.errors).toEqual([{ tab: "Contracts", row: 5, message: expect.stringContaining("Valid from") }]);
    expect(p.rates[0]).toMatchObject({ mealPlan: "BB", occupancy: "DBL", cents: 12000, row: 2 });
    expect(p.rooms[0]).toMatchObject({ pricingUnit: "ROOM", maxAdults: 3 });
    expect(p.tabsPresent).toEqual(["Contracts", "Periods", "Rooms", "Rates"]);
  });

  it("matches tab names loosely and reports missing required tabs and columns", () => {
    const loose = parseSheet({ " contracts ": tabs.Contracts!, PERIODS: tabs.Periods!, rooms: tabs.Rooms!, RATES: tabs.Rates! });
    expect(loose.contracts).toHaveLength(1);
    const missing = parseSheet({ Contracts: tabs.Contracts! });
    expect(missing.errors.filter((e) => e.row === 0).map((e) => e.tab)).toEqual(["Periods", "Rooms", "Rates"]);
    const noColumn = parseSheet({ ...tabs, Rates: [header("Hotel", "Contract"), ["a", "b"]] });
    expect(noColumn.errors.some((e) => e.tab === "Rates" && e.message.includes("missing from the header"))).toBe(true);
  });

  it("checks the child policy and rules for what they need", () => {
    const p = parseSheet({
      ...tabs,
      "Child policy": [
        header("Hotel", "Contract", "Applies to", "Age from", "Age to", "Charge", "Percent", "Amount"),
        ["Hill Hotel", "General 2027", "accommodation", "5", "12", "percent", "", ""],
        ["Hill Hotel", "General 2027", "accommodation", "5", "12", "percent", "50", ""],
        ["Hill Hotel", "General 2027", "meals", "12", "5", "free", "", ""],
      ],
      "Cancellation & stay": [
        header("Rule", "Hotel", "Contract", "Within days", "Penalty percent", "From", "To", "Min nights"),
        ["cancellation", "Hill Hotel", "General 2027", "21", "100", "", "", ""],
        ["min stay", "Hill Hotel", "General 2027", "", "", "2027-12-23", "2028-01-10", "5"],
        ["cancellation", "Hill Hotel", "General 2027", "", "", "", "", ""],
      ],
    });
    expect(p.childPolicy).toHaveLength(1);
    expect(p.cancellations).toHaveLength(1);
    expect(p.stayRules).toHaveLength(1);
    expect(p.errors.map((e) => e.row).sort()).toEqual([2, 4, 4, 5]); // 5 = the bad contract row carried over from the shared fixture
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
