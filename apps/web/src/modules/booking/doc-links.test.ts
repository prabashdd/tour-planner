import { describe, expect, it } from "vitest";
import { mapsLink, websiteLink } from "./doc-links";

describe("mapsLink", () => {
  it("is a Google Maps search for the name, the destination and Sri Lanka, with nothing else in it", () => {
    const link = mapsLink("Demo Kandy Hill Boutique", "Kandy");
    const url = new URL(link);
    expect(url.origin + url.pathname).toBe("https://www.google.com/maps/search/");
    expect(url.searchParams.get("api")).toBe("1");
    expect(url.searchParams.get("query")).toBe("Demo Kandy Hill Boutique, Kandy, Sri Lanka");
    expect([...url.searchParams.keys()].sort()).toEqual(["api", "query"]); // no key and no place id
  });

  it("escapes what could break a link and skips a missing destination", () => {
    const url = new URL(mapsLink("Cafe & Bar #1", null));
    expect(url.searchParams.get("query")).toBe("Cafe & Bar #1, Sri Lanka");
    expect(mapsLink("A", " ")).toContain("query=A%2C%20Sri%20Lanka");
  });
});

describe("websiteLink", () => {
  it("makes a clickable address of what master data holds", () => {
    expect(websiteLink("www.adamspeakhotels.com")).toBe("https://www.adamspeakhotels.com/");
    expect(websiteLink(" http://www.slightlychilled.tv/ ")).toBe("http://www.slightlychilled.tv/");
    expect(websiteLink("https://example.test/a?b=1")).toBe("https://example.test/a?b=1");
  });

  it("returns nothing for an empty or unusable value, and never a non-web address", () => {
    expect(websiteLink(null)).toBeNull();
    expect(websiteLink("   ")).toBeNull();
    expect(websiteLink("javascript:alert(1)")).toBeNull();
    expect(websiteLink("not a site")).toBeNull();
  });
});
