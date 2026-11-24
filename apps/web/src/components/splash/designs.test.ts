import { describe, expect, it } from "vitest";
import { chooseSplash, parseSplash, SPLASH_DESIGNS } from "./designs";

describe("the welcome screen before sign-in (ADR 0039)", () => {
  it("reads a design from a setting or a preview, in any case, and nothing else", () => {
    expect(SPLASH_DESIGNS).toEqual(["FULL_BLEED", "ARCH", "POSTCARD", "JOURNEY"]);
    expect(parseSplash("arch")).toBe("ARCH");
    expect(parseSplash(" JOURNEY ")).toBe("JOURNEY");
    for (const nope of ["NONE", "", "fireworks", undefined, null, 3]) expect(parseSplash(nope)).toBeNull();
  });

  it("shows the chosen design once per browser session, and none when switched off", () => {
    expect(chooseSplash("POSTCARD", undefined, false)).toBe("POSTCARD");
    expect(chooseSplash("POSTCARD", undefined, true)).toBeNull(); // already seen in this session
    expect(chooseSplash("NONE", undefined, false)).toBeNull();
  });

  it("always shows a previewed design, even when seen or switched off, and ignores a bad preview", () => {
    expect(chooseSplash("NONE", "ARCH", true)).toBe("ARCH");
    expect(chooseSplash("FULL_BLEED", "nonsense", false)).toBe("FULL_BLEED");
    expect(chooseSplash("FULL_BLEED", "nonsense", true)).toBeNull();
  });
});
