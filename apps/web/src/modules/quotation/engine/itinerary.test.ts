import { describe, expect, it } from "vitest";
import { AIRPORT_TBC_TEXT, buildItineraryDay, dayWindow, driveMinutes, activityFits, MEET_TBC_TEXT, toHhmm, toMinutes, type DayFacts } from "./itinerary";

const base: DayFacts = {
  date: "2027-01-11",
  dayNumber: 2,
  isFirst: false,
  isLast: false,
  locationName: "Kandy",
  arrivalTime: null,
  arrivalTransferMin: 0,
  departureTime: null,
  departureTransferMin: 0,
  move: null,
  checkOutOf: null,
  checkInTo: { name: "Hotel Kandy", time: "14:00" },
  mealPlan: "BB",
  mealPlanName: "Bed and Breakfast",
  outsideKm: 0,
  extraKm: 0,
  activities: [],
  guide: null,
  vehicle: "Van - Flat Roof",
};

describe("time helpers", () => {
  it("converts clock times", () => {
    expect(toMinutes("09:30")).toBe(570);
    expect(toHhmm(570)).toBe("09:30");
  });
  it("uses the recorded drive time, else 40 km/h", () => {
    expect(driveMinutes(100, 150)).toBe(150);
    expect(driveMinutes(100, null)).toBe(150);
    expect(driveMinutes(40, null)).toBe(60);
  });
});

describe("FR-2.5 / FR-2.6: the first and last day", () => {
  it("a morning arrival leaves most of the first day", () => {
    const w = dayWindow({ ...base, isFirst: true, arrivalTime: "08:00", arrivalTransferMin: 90 });
    // free from 08:00 + 60 + 90 = 10:30 until 18:00, less lunch
    expect(w.startMin).toBe(toMinutes("10:30"));
    expect(w.endMin).toBe(toMinutes("18:00"));
    expect(w.availableMin).toBe(450 - 60);
  });
  it("a late-evening arrival leaves nothing to do", () => {
    const w = dayWindow({ ...base, isFirst: true, arrivalTime: "19:30", arrivalTransferMin: 60 });
    expect(w.availableMin).toBe(0);
  });
  it("a night departure frees most of the last day; the airport buffer and transfer are taken off", () => {
    const w = dayWindow({ ...base, isLast: true, departureTime: "23:00", departureTransferMin: 120 });
    expect(w.endMin).toBe(toMinutes("18:00")); // 23:00 - 3h - 2h = 18:00, same as dusk
    const early = dayWindow({ ...base, isLast: true, departureTime: "14:00", departureTransferMin: 120 });
    expect(early.endMin).toBe(toMinutes("09:00"));
    expect(early.availableMin).toBe(60);
  });
  it("accounts for the drive on a day the group changes destination", () => {
    const w = dayWindow({ ...base, move: { fromName: "Colombo", km: 115, minutes: 180 } });
    expect(w.driveMin).toBe(180);
    expect(w.availableMin).toBe(600 - 180 - 60);
  });
  it("flags an activity that does not fit on a short arrival day (FR-7.2)", () => {
    const d = buildItineraryDay({
      ...base,
      isFirst: true,
      dayNumber: 1,
      arrivalTime: "14:00",
      arrivalTransferMin: 60,
      activities: [
        { id: "a", name: "Temple of the Tooth", minutes: 90 },
        { id: "b", name: "Botanical Gardens", minutes: 180 },
      ],
    });
    expect(d.notFitting).toEqual(["b"]);
    expect(d.fits).toBe(false);
    expect(d.warnings.join(" ")).toContain("Botanical Gardens");
  });
  it("an activity that fits raises no warning", () => {
    const d = buildItineraryDay({ ...base, activities: [{ id: "a", name: "Temple", minutes: 120 }] });
    expect(d.fits).toBe(true);
    expect(d.warnings).toEqual([]);
  });
  it("activityFits compares with what the day already holds", () => {
    const w = dayWindow(base);
    expect(activityFits(w, 0, 540)).toBe(true);
    expect(activityFits(w, 300, 300)).toBe(false);
  });
});

describe("FR-8.1: the day entry", () => {
  it("a move day shows the check-out, the drive and the check-in", () => {
    const d = buildItineraryDay({
      ...base,
      move: { fromName: "Colombo", km: 115, minutes: 180 },
      checkOutOf: { name: "Hotel Colombo", time: "12:00" },
    });
    const text = d.timeline.map((t) => t.text).join(" | ");
    expect(text).toContain("Check out of Hotel Colombo");
    expect(text).toContain("Drive from Colombo to Kandy: 115 km");
    expect(text).toContain("Check in at Hotel Kandy");
    expect(d.title).toBe("Colombo to Kandy");
    expect(d.totalKm).toBe(115);
  });
  it("the arrival day starts with the flight", () => {
    const d = buildItineraryDay({ ...base, isFirst: true, dayNumber: 1, arrivalTime: "09:30", arrivalTransferMin: 45, locationName: "Negombo" });
    expect(d.timeline[0]).toMatchObject({ time: "09:30" });
    expect(d.title).toBe("Arrival in Negombo");
  });
  it("the departure day ends with the airport transfer and the flight", () => {
    const d = buildItineraryDay({ ...base, isLast: true, dayNumber: 6, departureTime: "21:00", departureTransferMin: 150, checkOutOf: { name: "Hotel Kandy", time: "12:00" }, checkInTo: null });
    const last = d.timeline.slice(-2).map((t) => t.text);
    expect(last[0]).toContain("Leave for the airport");
    expect(last[1]).toBe("Flight departs");
    expect(d.timeline[0]!.text).toContain("Check out of Hotel Kandy");
  });
  it("never says the airport is 0 min away when no road time is recorded", () => {
    const d = buildItineraryDay({ ...base, isLast: true, dayNumber: 6, departureTime: "21:00", departureTransferMin: 0, checkOutOf: { name: "Hotel Kandy", time: "12:00" }, checkInTo: null });
    const leave = d.timeline.find((t) => t.text.startsWith("Leave for the airport"))!;
    expect(leave.text).not.toContain("0 min");
    expect(leave.text).toContain("by 18:00");
    expect(leave.time).toBeNull();
  });
  it("the meal plan and the outside-meal mileage appear on the day (FR-4.4)", () => {
    const d = buildItineraryDay({ ...base, outsideKm: 15 });
    expect(d.mealNote).toContain("Bed and Breakfast");
    expect(d.mealNote).toContain("+15 km");
    expect(d.totalKm).toBe(15);
  });
  it("warns when the guest reaches the hotel before check-in time", () => {
    const d = buildItineraryDay({ ...base, isFirst: true, dayNumber: 1, arrivalTime: "06:00", arrivalTransferMin: 60 });
    expect(d.warnings.join(" ")).toContain("before check-in");
  });
  it("the airport transfers count in the day's distance", () => {
    const first = buildItineraryDay({ ...base, isFirst: true, dayNumber: 1, arrivalTime: "09:00", arrivalTransferMin: 60, arrivalKm: 40 });
    expect(first.totalKm).toBe(40);
    const last = buildItineraryDay({ ...base, isLast: true, dayNumber: 5, departureTime: "20:00", departureTransferMin: 90, departureKm: 60, checkOutOf: { name: "Hotel Kandy", time: "11:00" }, checkInTo: null });
    expect(last.totalKm).toBe(60);
  });
  it("the check-out appears once on the departure day", () => {
    const d = buildItineraryDay({ ...base, isLast: true, dayNumber: 5, departureTime: "20:00", departureTransferMin: 90, checkOutOf: { name: "Hotel Kandy", time: "11:00" }, checkInTo: null });
    expect(d.timeline.filter((t) => t.text.startsWith("Check out")).length).toBe(1);
  });
  it("carries the Agent's own note for the day", () => {
    expect(buildItineraryDay({ ...base, agentNote: " Sunrise start " }).agentNote).toBe("Sunrise start");
    expect(buildItineraryDay(base).agentNote).toBeNull();
  });
});

describe("ADR 0035: a day planned before the flight is known", () => {
  it("plans the first day with the standard time but shows no time, and says so", () => {
    const d = buildItineraryDay({ ...base, isFirst: true, dayNumber: 1, arrivalTime: "12:00", arrivalAssumed: true, arrivalTransferMin: 60, locationName: "Negombo" });
    expect(d.timeline[0]).toEqual({ time: null, text: MEET_TBC_TEXT });
    expect(d.timeline.some((t) => t.text.startsWith("Flight lands"))).toBe(false);
    expect(d.warnings.join(" ")).toContain("standard time");
    expect(dayWindow({ ...base, isFirst: true, arrivalTime: "12:00", arrivalTransferMin: 60 }).startMin).toBe(toMinutes("12:00") + 60 + 60); // the window still reflects it
  });

  it("does the same for the last day", () => {
    const d = buildItineraryDay({ ...base, isLast: true, dayNumber: 5, departureTime: "18:00", departureAssumed: true, departureTransferMin: 60, locationName: "Negombo" });
    expect(d.timeline.at(-1)).toEqual({ time: null, text: AIRPORT_TBC_TEXT });
    expect(d.timeline.some((t) => t.text === "Flight departs")).toBe(false);
    expect(d.warnings.join(" ")).toContain("standard time");
  });
});
