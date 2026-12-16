import { describe, expect, it } from "vitest";
import { AIRPORT_TBC_TEXT, effectiveFlights, flightProblems, MEET_TBC_TEXT } from "@/modules/quotation";
import { basisCode, clean, lines, orderReference, roomCounts, withFlights } from "./doc-context";
import { lkrText, packageIncludes } from "./invoice-pdf";

describe("the hotel Reservation Voucher's building blocks (ADR 0034)", () => {
  it("sorts rooms into single, double or twin, triple and family by who sleeps there", () => {
    expect(roomCounts(["1 adult"])).toEqual({ single: 1, double: 0, triple: 0, family: 0 });
    expect(roomCounts(["2 adults", "Room 2 (2 adults, 1 child (5))", "Room 3 (2 adults, 2 children (4, 9))", "Room 4 (1 adult, 1 infant)"])).toEqual({ single: 1, double: 1, triple: 1, family: 1 });
    expect(roomCounts([])).toEqual({ single: 0, double: 0, triple: 0, family: 0 }); // a costing-sheet stay lists no rooms
  });

  it("abbreviates a meal plan the way a hotel writes it, and leaves an unknown one as it is", () => {
    expect([basisCode("Half Board"), basisCode("Bed and Breakfast"), basisCode("Full Board"), basisCode("Room Only"), basisCode("All Inclusive")]).toEqual(["HB", "BB", "FB", "RO", "AI"]);
    expect(basisCode("Dinner only")).toBe("Dinner only");
  });

  it("builds the reference from the Settings pattern", () => {
    const v = { ref: "QT-2026-0010", position: 1, confirmedIso: "2026-12-21" };
    expect(orderReference("{ref}/H{n}", v)).toBe("QT-2026-0010/H2");
    expect(orderReference("RED/{mm}/{yy}/{ref}-{n}", v)).toBe("RED/12/26/QT-2026-0010-2");
    expect(orderReference("  ", v)).toBe("QT-2026-0010/H2"); // an empty pattern falls back to ours
  });

  it("reads a Settings text area as one item per line", () => {
    expect(lines("Operations, Mr Perera\r\n\n  Hotline  \n")).toEqual(["Operations, Mr Perera", "Hotline"]);
    expect(lines("")).toEqual([]);
  });
});

describe("the client's days", () => {
  const day = (mealNote: string | null) => ({ timeline: [], mealNote, warnings: ["late"], notFitting: ["x"], fits: false }) as never;

  it("leaves out the extra distance of a meal outside the hotel", () => {
    expect(clean(day("Half Board; other meals outside the hotel (+12 km)")).mealNote).toBe("Half Board; other meals outside the hotel");
    expect(clean(day("Extra meal, lunch, outside the hotel (+12.5 km)")).mealNote).toBe("Extra meal, lunch, outside the hotel");
    expect(clean(day("Bed and Breakfast")).mealNote).toBe("Bed and Breakfast");
    expect(clean(day(null)).mealNote).toBeNull();
  });
});

describe("the invoice's new lines (ADR 0034)", () => {
  it("prints the rupee total at the exchange rate", () => {
    expect(lkrText(100_00, 338)).toBe("33,800.00");
    expect(lkrText(1_234_56, 333.5)).toBe("411,725.76");
  });

  it("says what the billed lines cover, once each and in the invoice's order", () => {
    const line = (section: string) => ({ section }) as never;
    expect(packageIncludes({ lines: [line("TRANSPORT"), line("ACCOMMODATION"), line("DRIVER_COSTS"), line("ACTIVITIES")] })).toBe("Accommodation, transport, entrance fees and activities");
    expect(packageIncludes({ lines: [] })).toBe("");
  });
});

describe("flights at confirmation (ADR 0035)", () => {
  const plan = { arrival: { flight: "", time: null, pointId: null }, departure: { flight: "UL 505", time: "21:15", pointId: null } };

  it("uses what was entered at confirmation, else what the plan carries", () => {
    expect(effectiveFlights(plan, null)).toEqual({ arrivalFlight: "", arrivalTime: null, departureFlight: "UL 505", departureTime: "21:15" });
    const entered = { arrivalFlight: "UL 504", arrivalTime: "07:40", departureFlight: "UL 505", departureTime: "22:00" };
    expect(effectiveFlights(plan, entered)).toEqual(entered);
  });

  it("asks for all four on a trip with transport, and for none on Accommodation Only", () => {
    const none = { arrivalFlight: "", arrivalTime: null, departureFlight: " ", departureTime: null };
    expect(Object.keys(flightProblems(none, "ROUND_TOUR")).sort()).toEqual(["arrivalFlight", "arrivalTime", "departureFlight", "departureTime"]);
    expect(flightProblems(none, "TRANSPORT_ONLY")).not.toEqual({});
    expect(flightProblems(none, "ACCOMMODATION_ONLY")).toEqual({});
    expect(flightProblems({ arrivalFlight: "UL 504", arrivalTime: "07:40", departureFlight: "UL 505", departureTime: "22:00" }, "ROUND_TOUR")).toEqual({});
  });

  it("swaps the 'to be confirmed' lines of the first and last day for the real times, and touches no other line", () => {
    const day = (timeline: { time: string | null; text: string }[]) => ({ timeline }) as never as Parameters<typeof withFlights>[0];
    const flights = { arrivalFlight: "UL 504", arrivalTime: "07:40", departureFlight: "UL 505", departureTime: "22:00" };
    const first = withFlights(day([{ time: null, text: MEET_TBC_TEXT }, { time: "10:00", text: "Lunch" }]), true, false, flights);
    expect(first.timeline).toEqual([{ time: "07:40", text: "Flight lands; meet the guest at the airport" }, { time: "10:00", text: "Lunch" }]);
    const last = withFlights(day([{ time: null, text: AIRPORT_TBC_TEXT }]), false, true, flights);
    expect(last.timeline).toEqual([{ time: null, text: "Transfer to the airport for the 22:00 flight" }]);
    const middle = day([{ time: null, text: MEET_TBC_TEXT }]);
    expect(withFlights(middle, false, false, flights)).toBe(middle);
  });
});
