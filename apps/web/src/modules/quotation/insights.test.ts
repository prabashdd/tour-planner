import { describe, expect, it } from "vitest";
import { computeFunnel, computeTurnaround, lastMonths, mondayOf, type InsightEvent } from "./insights";

const at = (iso: string) => new Date(`${iso}Z`);
const ev = (quotationId: number, kind: string, iso: string): InsightEvent => ({ quotationId, kind, at: at(iso) });

describe("the weeks and months of the charts (ADR 0037)", () => {
  it("finds the Monday of a week, and the last months oldest first", () => {
    expect(mondayOf("2026-11-24")).toBe("2026-11-23"); // a Tuesday
    expect(mondayOf("2026-11-22")).toBe("2026-11-16"); // a Sunday belongs to the week before
    expect(mondayOf("2026-11-23")).toBe("2026-11-23");
    expect(lastMonths("2026-02-10", 4)).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
  });
});

describe("review turnaround", () => {
  const today = "2026-11-24"; // the current week starts on Monday 23 November

  it("is the median wait from submitted to approved or returned, by the week of the review", () => {
    const t = computeTurnaround(
      [
        ev(1, "SUBMITTED", "2026-11-23T08:00:00"), ev(1, "APPROVED", "2026-11-23T10:00:00"), // 2 h, this week
        ev(2, "SUBMITTED", "2026-11-23T08:00:00"), ev(2, "RETURNED", "2026-11-23T14:00:00"), // 6 h, this week
        ev(3, "SUBMITTED", "2026-11-23T09:00:00"), ev(3, "APPROVED", "2026-11-23T10:00:00"), // 1 h, this week
        ev(4, "SUBMITTED", "2026-11-12T08:00:00"), ev(4, "APPROVED", "2026-11-14T08:00:00"), // 48 h, the week of 9 Nov
      ],
      today,
    );
    expect(t.weeks).toHaveLength(8);
    expect(t.weeks.at(-1)).toEqual({ start: "2026-11-23", medianHours: 2, reviewed: 3 });
    expect(t.weeks.find((w) => w.start === "2026-11-09")).toEqual({ start: "2026-11-09", medianHours: 48, reviewed: 1 });
    expect(t.weeks[0]).toEqual({ start: "2026-10-05", medianHours: null, reviewed: 0 });
    expect(t.reviewed).toBe(4);
    expect(t.medianHours).toBe(4); // 1, 2, 6, 48
  });

  it("counts a quotation sent again from the later submission, ignores a review with no submission, and leaves out what is older than the weeks", () => {
    const t = computeTurnaround(
      [
        ev(1, "SUBMITTED", "2026-11-18T08:00:00"), ev(1, "SUBMITTED", "2026-11-23T08:00:00"), ev(1, "APPROVED", "2026-11-23T09:00:00"), // withdrawn and sent again: 1 h
        ev(2, "APPROVED", "2026-11-23T09:00:00"), // no submission on record
        ev(3, "SUBMITTED", "2026-08-01T08:00:00"), ev(3, "APPROVED", "2026-08-02T08:00:00"), // far too old
      ],
      today,
    );
    expect(t.reviewed).toBe(1);
    expect(t.medianHours).toBe(1);
  });

  it("has no figure at all when nothing was reviewed", () => {
    expect(computeTurnaround([], today)).toMatchObject({ medianHours: null, reviewed: 0 });
  });
});

describe("the funnel by month", () => {
  it("counts each quotation once per step per month, and the share returned", () => {
    const f = computeFunnel(
      [
        ev(1, "SUBMITTED", "2026-11-03T08:00:00"), ev(1, "RETURNED", "2026-11-04T08:00:00"), ev(1, "SUBMITTED", "2026-11-05T08:00:00"), ev(1, "APPROVED", "2026-11-06T08:00:00"),
        ev(1, "AGENT_CONFIRMED", "2026-11-07T08:00:00"), ev(1, "CONVERTED", "2026-11-08T08:00:00"),
        ev(2, "SUBMITTED", "2026-10-20T08:00:00"), ev(2, "FINALIZED", "2026-10-20T09:00:00"), // a Manager's own: no review
        ev(3, "SUBMITTED", "2025-01-01T08:00:00"), // outside the six months
      ],
      "2026-11-24",
    );
    expect(f.months.map((m) => m.month)).toEqual(["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]);
    expect(f.months.at(-1)).toEqual({ month: "2026-11", submitted: 1, approved: 1, agentConfirmed: 1, booked: 1 });
    expect(f.months.at(-2)).toEqual({ month: "2026-10", submitted: 1, approved: 1, agentConfirmed: 0, booked: 0 });
    expect(f.returned).toBe(1);
    expect(f.approved).toBe(1); // reviews that ended in an approval; the Manager's own FINALIZED is not a review
  });
});
