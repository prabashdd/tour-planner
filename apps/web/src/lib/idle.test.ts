import { describe, expect, it } from "vitest";
import { idleStatus, secondsLeft } from "./idle";

const MIN = 60_000;

describe("idle sign-out rule (ADR 0060)", () => {
  it("is active until the warning, warns for the last minute, then signs out at the limit", () => {
    const limit = 15 * MIN;
    expect(idleStatus(0, limit, MIN)).toBe("active");
    expect(idleStatus(14 * MIN - 1, limit, MIN)).toBe("active");
    expect(idleStatus(14 * MIN, limit, MIN)).toBe("warn");
    expect(idleStatus(15 * MIN - 1, limit, MIN)).toBe("warn");
    expect(idleStatus(15 * MIN, limit, MIN)).toBe("out");
    expect(idleStatus(3 * 60 * MIN, limit, MIN)).toBe("out"); // a laptop that slept for hours
  });

  it("counts the seconds left, rounding up, never below zero", () => {
    expect(secondsLeft(14 * MIN, 15 * MIN)).toBe(60);
    expect(secondsLeft(14 * MIN + 500, 15 * MIN)).toBe(60);
    expect(secondsLeft(15 * MIN - 1, 15 * MIN)).toBe(1);
    expect(secondsLeft(20 * MIN, 15 * MIN)).toBe(0);
  });
});
