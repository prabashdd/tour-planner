import { describe, expect, it } from "vitest";
import { hotelEmails, parseEmailList } from "./hotel-emails";

describe("a hotel's email addresses", () => {
  it("splits on commas, semicolons, spaces and new lines", () => {
    expect(parseEmailList("res@hotel.lk, sales@hotel.lk;  gm@hotel.lk\nfo@hotel.lk").emails).toEqual(["res@hotel.lk", "sales@hotel.lk", "gm@hotel.lk", "fo@hotel.lk"]);
  });
  it("keeps each address once, whatever the letter case", () => {
    expect(parseEmailList("Res@Hotel.lk, res@hotel.lk").emails).toEqual(["Res@Hotel.lk"]);
  });
  it("names the entries that are not addresses", () => {
    expect(parseEmailList("res@hotel.lk, not-an-email, a@b").bad).toEqual(["not-an-email", "a@b"]);
  });
  it("reads a stored list back, and nothing for a blank record", () => {
    expect(hotelEmails("res@hotel.lk, sales@hotel.lk")).toEqual(["res@hotel.lk", "sales@hotel.lk"]);
    expect(hotelEmails(null)).toEqual([]);
  });
});
