import { z } from "zod";

/**
 * Wording for a city tour's mini itinerary (ADR 0016): the prompt for a model, and the reading of its reply. Pure, so the same prompt serves the "Draft with
 * AI" button and the "Copy prompt for ChatGPT" option. Only the tour and stop names go into it, never anything about a guest or a booking.
 */

export type DraftRequest = { tourName: string; destinations: readonly string[]; stops: readonly string[] };

export type TourDraft = { intro: string; closing: string; stops: { name: string; text: string }[] };

const SHAPE = '{"intro": "...", "closing": "...", "stops": [{"name": "<the stop name exactly as given>", "text": "..."}]}';

export const DRAFT_SYSTEM =
  "You write short client-facing itinerary wording for Serene Travels, a tour operator in Sri Lanka. Write in English in a warm, brief, professional voice. " +
  "For each stop write one or two sentences on what the guests will see or do there. Do not mention prices, opening hours, ticket rules, distances or times. " +
  'Do not invent facts you are not sure of; keep to what the place is well known for. No emojis, no hashtags, no superlatives such as "world-famous". ' +
  "Reply with one JSON object only.";

export function draftPrompt(req: DraftRequest): { system: string; user: string } {
  const user = [
    `Tour: ${req.tourName}`,
    `Destinations: ${req.destinations.join(", ") || "Sri Lanka"}`,
    "Stops, in the order the guests visit them:",
    ...req.stops.map((s, i) => `${i + 1}. ${s}`),
    "",
    'Write "intro" (one or two sentences welcoming the guests to the tour), "closing" (one sentence to end the tour) and "text" for every stop.',
    `Reply with JSON of this shape: ${SHAPE}`,
  ].join("\n");
  return { system: DRAFT_SYSTEM, user };
}

/** The same prompt as one block of text to paste into ChatGPT. */
export function copyablePrompt(req: DraftRequest): string {
  const { system, user } = draftPrompt(req);
  return `${system}\n\n${user}`;
}

const replySchema = z.object({
  intro: z.string().optional().default(""),
  closing: z.string().optional().default(""),
  stops: z.array(z.object({ name: z.string(), text: z.string().optional().default("") })).default([]),
});

const clip = (v: string, max: number) => v.replace(/\s+/g, " ").trim().slice(0, max);

/**
 * Read a model's reply (an object, or text that may have a code fence or a sentence around the JSON) into a draft for these stop names. A stop the reply
 * does not mention comes back with empty text; texts are tidied and cut to the length the form allows. Throws an Error with a message if there is no JSON.
 */
export function parseDraft(raw: unknown, stopNames: readonly string[]): TourDraft {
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
  const byName = new Map(parsed.data.stops.map((s) => [s.name.trim().toLowerCase(), s.text]));
  return {
    intro: clip(parsed.data.intro, 600),
    closing: clip(parsed.data.closing, 300),
    stops: stopNames.map((name) => ({ name, text: clip(byName.get(name.trim().toLowerCase()) ?? "", 600) })),
  };
}
