import { describe, expect, it } from "vitest";
import { colomboToday, HOLIDAYS, HOLIDAYS_THROUGH, holidaysOn, poyaNotice, poyaShortName } from "./holidays";

describe("Sri Lanka's holidays (ADR 0070, 0071)", () => {
  it("are 25 for each of 2026 and 2027, in date order, one a day, none after the year the list is complete for", () => {
    const dates = HOLIDAYS.map((h) => h.date);
    expect(dates).toHaveLength(50);
    expect(dates.filter((d) => d.startsWith("2026"))).toHaveLength(25);
    expect(dates.filter((d) => d.startsWith("2027"))).toHaveLength(25);
    expect([...dates].sort()).toEqual(dates);
    expect(new Set(dates).size).toBe(dates.length);
    expect(dates.every((d) => d <= HOLIDAYS_THROUGH)).toBe(true);
  });

  it("have 12 Full Moon Poya days in 2026, about a month apart, and not the day following Vesak", () => {
    const poyas = HOLIDAYS.filter((h) => h.kind === "poya" && h.date.startsWith("2026"));
    expect(poyas).toHaveLength(12);
    for (let i = 1; i < poyas.length; i++) {
      const days = (Date.parse(poyas[i]!.date) - Date.parse(poyas[i - 1]!.date)) / 86_400_000;
      expect(days).toBeGreaterThanOrEqual(28);
      // the full moon of 1 May is on the list as May Day only, so Bak (1 April) to Vesak (30 May) is two months: as supplied, to be checked with the office
      expect(days).toBeLessThanOrEqual(poyas[i]!.date === "2026-05-30" ? 59 : 31);
    }
    expect(holidaysOn("2026-05-30")).toEqual([{ date: "2026-05-30", name: "Vesak Full Moon Poya Day", kind: "poya" }]);
    expect(holidaysOn("2026-05-31")[0]).toMatchObject({ name: "Day following Vesak Full Moon Poya Day", kind: "public" });
    expect(holidaysOn("2026-05-01")[0]).toMatchObject({ kind: "public" }); // May Day, not a Poya
    expect(holidaysOn("2026-06-01")).toEqual([]);
  });

  it("have 12 Full Moon Poya days in 2027, a month apart, with Vesak on 20 May and the day following a holiday of its own", () => {
    const poyas = HOLIDAYS.filter((h) => h.kind === "poya" && h.date.startsWith("2027"));
    expect(poyas).toHaveLength(12);
    for (let i = 1; i < poyas.length; i++) {
      const days = (Date.parse(poyas[i]!.date) - Date.parse(poyas[i - 1]!.date)) / 86_400_000;
      expect(days).toBeGreaterThanOrEqual(28);
      expect(days).toBeLessThanOrEqual(31);
    }
    expect(holidaysOn("2027-05-20")[0]).toMatchObject({ name: "Vesak Full Moon Poya Day", kind: "poya" });
    expect(holidaysOn("2027-05-21")[0]).toMatchObject({ kind: "public" });
    expect(holidaysOn("2027-12-25")[0]).toMatchObject({ name: "Christmas Day" });
  });

  it("tell today's Poya, and tomorrow's, and nothing on other days", () => {
    expect(poyaShortName("Unduvap Full Moon Poya Day")).toBe("Unduvap");
    expect(poyaNotice("2026-12-23")).toEqual({ when: "today", name: "Unduvap" });
    expect(poyaNotice("2026-12-22")).toEqual({ when: "tomorrow", name: "Unduvap" });
    expect(poyaNotice("2026-12-10")).toBeNull();
    expect(poyaNotice("2026-05-29")).toEqual({ when: "tomorrow", name: "Vesak" });
    expect(poyaNotice("2026-05-30")).toEqual({ when: "today", name: "Vesak" });
    expect(poyaNotice("2026-05-31")).toBeNull(); // the day following is a holiday, not a Poya
    expect(poyaNotice("2027-01-21")).toEqual({ when: "tomorrow", name: "Duruthu" });
    expect(poyaNotice("2027-01-22")).toEqual({ when: "today", name: "Duruthu" });
    expect(poyaNotice("2028-01-01")).toBeNull(); // 2028 is not in the list yet
  });

  it("take Colombo's date, not the server's", () => {
    // 20:00 UTC on 22 December is already 01:30 on 23 December in Colombo (UTC+5:30)
    expect(colomboToday(new Date("2026-12-22T20:00:00Z"))).toBe("2026-12-23");
    expect(colomboToday(new Date("2026-12-22T18:00:00Z"))).toBe("2026-12-22");
  });
});
