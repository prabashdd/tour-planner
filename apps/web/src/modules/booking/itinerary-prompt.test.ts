import { describe, expect, it } from "vitest";
import type { ItineraryDay } from "@/modules/quotation";
import { blankWritten, buildItineraryPrompt, parseWritten, planText, WRITER_SYSTEM, writerPrompt, writtenSchema } from "./itinerary-prompt";

const day = (dayNumber: number, over: Partial<ItineraryDay> = {}): ItineraryDay =>
  ({ date: `2027-01-${String(9 + dayNumber).padStart(2, "0")}`, dayNumber, title: `Day ${dayNumber} title`, location: "Kandy", timeline: [{ time: "09:00", text: "Temple (about 2 h)" }], mealPlanName: null, mealNote: "Bed and Breakfast", agentNote: null, vehicle: null, guide: null, totalKm: 0, windowMinutes: 0, usedMinutes: 0, fits: true, notFitting: [], warnings: [], ...over }) as ItineraryDay;
const input = { reference: "QT-1", party: "2 adults", days: [day(1), day(2, { timeline: [{ time: "10:00", text: "Tour, stops: A, B", title: "City Tour (about 4 h)", details: [{ time: "10:00", text: "A: nice" }, { time: null, text: "Bye" }] }] })], hotels: [{ destination: "Kandy", property: "Hill Hotel", checkIn: "2027-01-10", checkOut: "2027-01-12" }] };

describe("the prompt for the written itinerary", () => {
  it("holds the plan with its times, the tour's own lines and the hotels, and asks for JSON for every day", () => {
    const text = planText(input);
    expect(text).toContain("Trip: 2 adults");
    expect(text).toContain("Day 1, Sun, 10 Jan 2027: Day 1 title (Kandy)");
    expect(text).toContain("- 09:00 Temple (about 2 h)");
    expect(text).toContain("- 10:00 City Tour (about 4 h)\n    - 10:00 A: nice\n    - Bye");
    expect(text).not.toContain("stops: A, B");
    expect(text).toContain("- Hill Hotel, Kandy: 2027-01-10 to 2027-01-12");
    const { system, user } = writerPrompt(input);
    expect(system).toBe(WRITER_SYSTEM);
    expect(system).toContain("never repeat the times");
    expect(user).toContain("one entry in \"days\" for each of the 2 days");
    expect(buildItineraryPrompt(input)).toContain(WRITER_SYSTEM);
  });
});

describe("reading the written itinerary", () => {
  it("keeps exactly the booking's days: a missing day is blank, an extra day is dropped, texts are tidied", () => {
    const reply = { intro: " Hello.  ", closing: "Bye.", days: [{ day: 2, heading: " Lake  day ", summary: "Calm\nwater." }, { day: 9, heading: "Extra", summary: "x" }] };
    expect(parseWritten(reply, [1, 2])).toEqual({ intro: "Hello.", closing: "Bye.", days: [{ dayNumber: 1, heading: "", summary: "" }, { dayNumber: 2, heading: "Lake day", summary: "Calm water." }] });
  });

  it("reads a pasted reply with a code fence and numbers written as text, and rejects what is not JSON", () => {
    expect(parseWritten('Sure!\n```json\n{"days":[{"day":"1","heading":"H","summary":"S"}]}\n```', [1]).days[0]).toEqual({ dayNumber: 1, heading: "H", summary: "S" });
    expect(() => parseWritten("no json", [1])).toThrow("no JSON");
    expect(() => parseWritten("{oops}", [1])).toThrow("not valid JSON");
    expect(() => parseWritten({ days: "nope" }, [1])).toThrow("expected form");
  });

  it("cuts long texts, starts blank from the plan's titles, and checks what is stored", () => {
    expect(parseWritten({ intro: "x".repeat(2000), days: [] }, []).intro).toHaveLength(1200);
    expect(blankWritten([{ dayNumber: 1, title: "Arrive" }, { dayNumber: 2 }])).toEqual({ intro: "", closing: "", days: [{ dayNumber: 1, heading: "Arrive", summary: "" }, { dayNumber: 2, heading: "", summary: "" }] });
    expect(writtenSchema.safeParse({ intro: "x".repeat(1201), closing: "", days: [] }).success).toBe(false);
    expect(writtenSchema.safeParse({ intro: "", closing: "", days: [{ dayNumber: 1, heading: "H", summary: "S" }] }).success).toBe(true);
  });
});
