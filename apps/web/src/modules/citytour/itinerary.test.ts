import { describe, expect, it } from "vitest";
import { copyablePrompt, DRAFT_SYSTEM, draftPrompt, parseDraft } from "./drafting";
import { stopMinutes, tourBody } from "./itinerary";
import type { CityTourStop } from "./rules";

const stop = (id: number, name: string, over: Partial<CityTourStop> = {}): CityTourStop => ({
  id,
  name,
  kind: "ON_REQUEST",
  fees: { FOREIGN: { adult: 0, child: null }, SAARC: { adult: null, child: null }, LOCAL: { adult: null, child: null } },
  groupFeeCents: null,
  groupSize: null,
  taxIncluded: true,
  chargeKind: "ENTRANCE",
  paidOnSite: false,
  preTicked: false,
  seasonMonths: [],
  notes: null,
  itineraryText: null,
  visitMinutes: null,
  ...over,
});
const tour = { durationMinutes: 240, introText: "Welcome to the city.", closingText: "Back at the hotel." };

describe("a city tour's mini itinerary", () => {
  it("opens with the intro, lists the stops with times from the tour's start, and ends with the closing line", () => {
    const stops = [stop(1, "Temple", { itineraryText: "A quiet temple.", visitMinutes: 45 }), stop(2, "Market", { itineraryText: "Local life." }), stop(3, "Lake")];
    expect(tourBody(tour, stops)).toEqual([
      { offsetMin: null, text: "Welcome to the city." },
      { offsetMin: 0, text: "Temple: A quiet temple." },
      { offsetMin: 45, text: "Market: Local life." },
      { offsetMin: 45 + 95, text: "Lake" },
      { offsetMin: null, text: "Back at the hotel." },
    ]);
  });

  it("shares what is left of the tour's length between the stops with no minutes of their own, in steps of 5, at least 15", () => {
    expect(stopMinutes({ durationMinutes: 240 }, [stop(1, "A"), stop(2, "B"), stop(3, "C")])).toEqual([80, 80, 80]);
    expect(stopMinutes({ durationMinutes: 240 }, [stop(1, "A", { visitMinutes: 60 }), stop(2, "B"), stop(3, "C")])).toEqual([60, 90, 90]);
    expect(stopMinutes({ durationMinutes: 30 }, [stop(1, "A"), stop(2, "B"), stop(3, "C")])).toEqual([15, 15, 15]);
    expect(stopMinutes({ durationMinutes: 240 }, [])).toEqual([]);
  });

  it("says when the entrance is paid at the site, and leaves out lines that have nothing to say", () => {
    const lines = tourBody({ durationMinutes: 120, introText: null, closingText: "  " }, [stop(1, "Hanuman Temple", { paidOnSite: true, itineraryText: "Reached by Tuk Tuk." })]);
    expect(lines).toEqual([{ offsetMin: 0, text: "Hanuman Temple (entrance paid at the site): Reached by Tuk Tuk." }]);
  });

  it("the Agent's own wording replaces a line for one quotation; a stop that is not on the tour has no line", () => {
    const stops = [stop(1, "Temple", { itineraryText: "Standard." })];
    const lines = tourBody(tour, stops, { intro: "Hello Mr Silva.", "1": "Our own words.", closing: "See you.", "99": "Ignored" });
    expect(lines.map((l) => l.text)).toEqual(["Hello Mr Silva.", "Temple: Our own words.", "See you."]);
  });
});

describe("the prompt for the wording", () => {
  it("holds only the tour and stop names, in order, and asks for JSON", () => {
    const { system, user } = draftPrompt({ tourName: "Colombo City Tour", destinations: ["Colombo"], stops: ["Gangaramaya Temple", "Lotus Tower"] });
    expect(system).toBe(DRAFT_SYSTEM);
    expect(system).toContain("Do not mention prices");
    expect(user).toContain("Tour: Colombo City Tour");
    expect(user).toContain("Destinations: Colombo");
    expect(user).toContain("1. Gangaramaya Temple\n2. Lotus Tower");
    expect(user).toContain('"intro"');
    expect(copyablePrompt({ tourName: "T", destinations: [], stops: ["A"] })).toContain("Destinations: Sri Lanka");
  });
});

describe("reading a reply", () => {
  const stops = ["Gangaramaya Temple", "Lotus Tower", "Missing One"];

  it("matches stops by name and tidies the text", () => {
    const reply = { intro: " Welcome.  ", closing: "Bye.", stops: [{ name: "lotus tower", text: "A  tall\nspire." }, { name: "Gangaramaya Temple", text: "A temple." }] };
    expect(parseDraft(reply, stops)).toEqual({
      intro: "Welcome.",
      closing: "Bye.",
      stops: [{ name: "Gangaramaya Temple", text: "A temple." }, { name: "Lotus Tower", text: "A tall spire." }, { name: "Missing One", text: "" }],
    });
  });

  it("reads JSON out of a pasted ChatGPT reply with a code fence and a sentence around it", () => {
    const text = 'Sure! Here you go:\n```json\n{"intro":"Hi","closing":"Bye","stops":[{"name":"Lotus Tower","text":"Tall."}]}\n```\nAnything else?';
    expect(parseDraft(text, ["Lotus Tower"]).stops).toEqual([{ name: "Lotus Tower", text: "Tall." }]);
  });

  it("cuts long texts to the length the form allows, and says what is wrong with a bad reply", () => {
    expect(parseDraft({ intro: "x".repeat(900), stops: [] }, []).intro).toHaveLength(600);
    expect(() => parseDraft("no json here", stops)).toThrow("no JSON");
    expect(() => parseDraft("{not json}", stops)).toThrow("not valid JSON");
    expect(() => parseDraft({ stops: "nope" }, stops)).toThrow("expected form");
  });
});
