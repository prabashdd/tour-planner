import { describe, expect, it } from "vitest";
import { mealPreference, stripHotelTimes } from "./stay-text";

describe("the meal preference wording", () => {
  it("is the plan, then the dietary needs", () => {
    expect(mealPreference({ mealPlan: "Half Board", dietary: ["Veg", "Halal"] })).toBe("Half Board. Dietary needs: Veg; Halal");
    expect(mealPreference({ mealPlan: "Bed and Breakfast", dietary: [] })).toBe("Bed and Breakfast");
    expect(mealPreference({ mealPlan: "", dietary: [] })).toBe("");
  });
});

describe("hotel times on the client's days", () => {
  it("are taken off the check in and check out lines, with their time", () => {
    expect(stripHotelTimes({ time: "14:00", text: "Check in at Riff Hikkaduwa (from 14:00)" })).toEqual({ time: null, text: "Check in at Riff Hikkaduwa" });
    expect(stripHotelTimes({ time: "08:00", text: "Check out of Riff Hikkaduwa (by 11:00)" })).toEqual({ time: null, text: "Check out of Riff Hikkaduwa" });
    expect(stripHotelTimes({ time: null, text: "Check in at Aprota Villas" })).toEqual({ time: null, text: "Check in at Aprota Villas" });
  });
  it("leaves every other line alone", () => {
    const line = { time: "10:30", text: "Visit the fort (about 2 h)" };
    expect(stripHotelTimes(line)).toBe(line);
  });
});
