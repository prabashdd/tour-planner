import { aiIsConfigured, draftJson } from "@/modules/ai/server";
import { draftPrompt, parseDraft, type DraftRequest, type TourDraft } from "./drafting";

/** Whether the Draft with AI button can work (drafting is on and a key is set). */
export const draftingAvailable = (): Promise<boolean> => aiIsConfigured();

/** Ask the model for the wording of a tour and its stops. A draft only: nothing is saved. */
export async function draftTourTexts(req: DraftRequest): Promise<TourDraft> {
  const stops = req.stops.map((s) => s.trim()).filter(Boolean);
  const { system, user } = draftPrompt({ ...req, stops });
  const reply = await draftJson({ system, user });
  return parseDraft(reply, stops);
}
