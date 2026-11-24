import { describe, expect, it } from "vitest";
import { chooseSplash, parseSplash, SPLASH_DESIGNS } from "./designs";

describe("the welcome screen before sign-in (ADR 0039)", () => {
  it("reads a design from a setting or a preview, in any case, and nothing else", () => {
    expect(SPLASH_DESIGNS).toEqual(["FULL_BLEED", "ARCH", "POSTCARD", "JOURNEY"]);
    expect(parseSplash("arch")).toBe("ARCH");
    expect(parseSplash(" JOURNEY ")).toBe("JOURNEY");
    for (const nope of ["NONE", "", "fireworks", undefined, null, 3]) expect(parseSplash(nope)).toBeNull();
  });

  it("shows the chosen design on every visit by default, and once per browser session when asked", () => {
    expect(chooseSplash("POSTCARD", undefined, false)).toBe("POSTCARD");
    expect(chooseSplash("POSTCARD", undefined, true)).toBe("POSTCARD"); // seen already, but the default is every visit
    expect(chooseSplash("POSTCARD", undefined, true, "EVERY_VISIT")).toBe("POSTCARD");
    expect(chooseSplash("POSTCARD", undefined, false, "SESSION")).toBe("POSTCARD");
    expect(chooseSplash("POSTCARD", undefined, true, "SESSION")).toBeNull();
    expect(chooseSplash("NONE", undefined, false)).toBeNull();
  });

  it("leaves it out where the sign-in page carries a message to read", () => {
    expect(chooseSplash("ARCH", undefined, false, "EVERY_VISIT", true)).toBeNull();
    expect(chooseSplash("ARCH", "JOURNEY", false, "EVERY_VISIT", true)).toBe("JOURNEY"); // a preview still shows
  });

  it("always shows a previewed design, even when seen or switched off, and ignores a bad preview", () => {
    expect(chooseSplash("NONE", "ARCH", true)).toBe("ARCH");
    expect(chooseSplash("FULL_BLEED", "nonsense", false)).toBe("FULL_BLEED");
    expect(chooseSplash("FULL_BLEED", "nonsense", true, "SESSION")).toBeNull();
  });
});
