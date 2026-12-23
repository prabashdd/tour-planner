import { z } from "zod";
import type { ItineraryDay } from "@/modules/quotation";
import { stripHotelTimes } from "./stay-text";

/**
 * The written itinerary (ADR 0017): the prompt for ChatGPT, and the reading of its reply. The prompt holds the plan, the times, the places, the hotels and the
 * city tours' own wording, and nothing about the guests: no names, no contacts, no prices. The reply is the intro, a heading and story per day, and the closing;
 * the timed lines of each day stay the system's own, so a time or a place can never be invented.
 */
export type PromptInput = { reference: string; party: string; days: readonly ItineraryDay[]; hotels: readonly { destination: string; property: string; checkIn: string; checkOut: string }[] };

export type WrittenItinerary = { intro: string; closing: string; days: { dayNumber: number; heading: string; summary: string }[] };

const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const SHAPE = '{"intro": "...", "days": [{"day": 1, "heading": "...", "summary": "..."}], "closing": "..."}';

export const WRITER_SYSTEM =
  "You write client itineraries for Serene Travels, a tour operator in Sri Lanka. In English, in a warm, brief, professional voice, write the narrative of a trip from the plan you are given. " +
  "The timed lines of each day will be printed exactly as given beside your text, so never repeat the times and never change, add or remove a place, hotel or time. " +
  "Write a rich, detailed narrative: an intro of four or five sentences that sets the scene of the whole journey; for each day a heading of at most eight words and a summary of six to nine sentences (about 100 to 150 words) that match that day's plan; and a closing of three or four sentences. " +
  "In each day's summary, describe what the guests will see and experience at each place in the plan, in the order of the day: the setting and landscape, the history, culture or wildlife that makes the place worth visiting, the drive between places and what the road passes through, and the hotel they arrive at or leave (name it) and the feel of it. Mention the meals given in the plan. " +
  "Use only well-known facts about the places named in the plan; add nothing about a place that is not in it. Do not mention prices, opening hours, ticket rules or anything about the guests. Do not invent facts you are not sure of. No emojis. Reply with one JSON object only.";

/** The plan as the writer sees it: the party size, each day with its timed lines (a city tour with its own mini itinerary), and the hotels. */
export function planText(input: PromptInput): string {
  const out: string[] = [`Trip: ${input.party}`];
  for (const d of input.days) {
    out.push("", `Day ${d.dayNumber}, ${weekday(d.date)}: ${d.title} (${d.location})`);
    for (const t of d.timeline) {
      const line = stripHotelTimes(t);
      out.push(`- ${line.time ? `${line.time} ` : ""}${t.details?.length ? (t.title ?? line.text) : line.text}`);
      for (const x of t.details ?? []) out.push(`    - ${x.time ? `${x.time} ` : ""}${x.text}`);
    }
    if (d.mealNote) out.push(`  Meals: ${d.mealNote}`);
    for (const x of d.specials ?? []) out.push(`  Special request: ${x}`);
  }
  if (input.hotels.length) {
    out.push("", "Hotels:");
    for (const h of input.hotels) out.push(`- ${h.property}, ${h.destination}: ${h.checkIn} to ${h.checkOut}`);
  }
  return out.join("\n");
}

export function writerPrompt(input: PromptInput): { system: string; user: string } {
  return { system: WRITER_SYSTEM, user: `${planText(input)}\n\nReply with JSON of this shape, one entry in "days" for each of the ${input.days.length} days, "day" being the day number: ${SHAPE}` };
}

/** The same prompt as one block of text to paste into ChatGPT. */
export function buildItineraryPrompt(input: PromptInput): string {
  const { system, user } = writerPrompt(input);
  return `${system}\n\n${user}`;
}

export const LIMITS = { intro: 1200, closing: 700, heading: 120, summary: 1500 } as const;

const clip = (v: string, max: number) => v.replace(/\s+/g, " ").trim().slice(0, max);

const replySchema = z.object({
  intro: z.string().optional().default(""),
  closing: z.string().optional().default(""),
  days: z.array(z.object({ day: z.coerce.number().int(), heading: z.string().optional().default(""), summary: z.string().optional().default("") })).default([]),
});

/** A blank written itinerary for these day numbers (each day's heading may start from the plan's own title). */
export function blankWritten(days: readonly { dayNumber: number; title?: string }[]): WrittenItinerary {
  return { intro: "", closing: "", days: days.map((d) => ({ dayNumber: d.dayNumber, heading: clip(d.title ?? "", LIMITS.heading), summary: "" })) };
}

/**
 * Read a reply (an object, or text with a code fence or a sentence around the JSON) into a written itinerary for exactly these day numbers: a day the reply
 * leaves out comes back blank, an extra day is dropped, texts are tidied and cut to length. Throws an Error with a message if there is no usable JSON.
 */
export function parseWritten(raw: unknown, dayNumbers: readonly number[]): WrittenItinerary {
  let value = raw;
  if (typeof raw === "string") {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("There is no JSON in that reply.");
    try {
      value = JSON.parse(raw.slice(start, end + 1));
    } catch {
      throw new Error("That reply is not valid JSON.");
    }
  }
  const parsed = replySchema.safeParse(value);
  if (!parsed.success) throw new Error("That reply is not in the expected form.");
  const byDay = new Map(parsed.data.days.map((d) => [d.day, d]));
  return {
    intro: clip(parsed.data.intro, LIMITS.intro),
    closing: clip(parsed.data.closing, LIMITS.closing),
    days: dayNumbers.map((n) => ({ dayNumber: n, heading: clip(byDay.get(n)?.heading ?? "", LIMITS.heading), summary: clip(byDay.get(n)?.summary ?? "", LIMITS.summary) })),
  };
}

/** What a stored or edited written itinerary must look like (used when a Manager saves it and when the documents read it back). */
export const writtenSchema = z.object({
  intro: z.string().max(LIMITS.intro).default(""),
  closing: z.string().max(LIMITS.closing).default(""),
  days: z.array(z.object({ dayNumber: z.number().int().min(1).max(400), heading: z.string().max(LIMITS.heading).default(""), summary: z.string().max(LIMITS.summary).default("") })).max(400),
});
