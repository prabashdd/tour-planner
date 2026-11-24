import { describe, expect, it } from "vitest";
import { buildTimeline } from "./dashboard";

const vehicles = [
  { id: 1, label: "CAR-1", sub: "Car" },
  { id: 2, label: "VAN-2", sub: "Van" },
  { id: 3, label: "BUS-3", sub: "Coach" },
];
const trip = (id: number, startDate: string, endDate: string, vehicleId: number | null, gaps: string[] = [], needsTransport = true) => ({ id, reference: `QT-${id}`, clientName: `Client ${id}`, startDate, endDate, vehicleId, needsTransport, gaps });

describe("the vehicles timeline (ADR 0037)", () => {
  const start = "2027-01-05";

  it("puts each trip on its vehicle's lane at the right column and span, busy vehicles first", () => {
    const t = buildTimeline([trip(10, "2027-01-10", "2027-01-14", 2), trip(11, "2027-01-06", "2027-01-08", 1, ["no driver chosen"])], vehicles, start);
    expect(t.lanes.map((l) => l.label)).toEqual(["CAR-1", "VAN-2", "BUS-3"]);
    expect(t.lanes[0]!.rows[0]![0]).toMatchObject({ id: 11, startCol: 1, span: 3, ready: false, gaps: ["no driver chosen"] });
    expect(t.lanes[1]!.rows[0]![0]).toMatchObject({ id: 10, startCol: 5, span: 5, ready: true });
    expect(t.lanes[2]!.rows).toEqual([]); // idle
  });

  it("cuts a trip at the window's edges and says so; leaves out trips outside it and trips without transport", () => {
    const t = buildTimeline([trip(1, "2027-01-01", "2027-01-07", 1), trip(2, "2027-02-10", "2027-02-15", 2), trip(3, "2027-01-20", "2027-03-01", 3), trip(4, "2027-01-08", "2027-01-09", 1, [], false)], vehicles, start, 30);
    const bars = t.lanes.flatMap((l) => l.rows.flat());
    expect(bars.map((b) => b.id).sort()).toEqual([1, 3]);
    expect(bars.find((b) => b.id === 1)).toMatchObject({ startCol: 0, span: 3, cutLeft: true, cutRight: false });
    expect(bars.find((b) => b.id === 3)).toMatchObject({ startCol: 15, span: 15, cutLeft: false, cutRight: true });
  });

  it("gives trips with no vehicle their own lane first, and stacks trips that overlap on one vehicle", () => {
    const t = buildTimeline([trip(1, "2027-01-06", "2027-01-08", null), trip(2, "2027-01-10", "2027-01-12", 1), trip(3, "2027-01-11", "2027-01-13", 1)], vehicles, start);
    expect(t.lanes[0]).toMatchObject({ key: "none", label: "No vehicle yet" });
    const car = t.lanes.find((l) => l.label === "CAR-1")!;
    expect(car.rows).toHaveLength(2); // an accepted clash is shown, not hidden
    expect(car.rows.map((r) => r.map((b) => b.id))).toEqual([[2], [3]]);
  });

  it("shows at most the given number of vehicle lanes", () => {
    expect(buildTimeline([], vehicles, start, 30, 2).lanes).toHaveLength(2);
  });
});
