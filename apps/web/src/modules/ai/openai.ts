import { getSecret, getSetting } from "@/modules/settings/server";
import { DomainError } from "@/modules/shared";

/**
 * Drafting text with OpenAI (ADR 0016). One call: a system instruction and a user message in, one JSON object out. The caller sends only what it may
 * (tour and stop names), never guest or booking details; what comes back is a draft that a person reads before it is saved.
 */

type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;

export type AiConfig = { apiKey: string; model: string; baseUrl: string };

/** The key and model when drafting is switched on and a key is set (Settings or the OPENAI_API_KEY variable), otherwise null. */
export async function activeAiConfig(env: Env = process.env): Promise<AiConfig | null> {
  if (!(await getSetting("ai.drafting_enabled"))) return null;
  const apiKey = await getSecret("ai.openai_api_key", env);
  if (!apiKey) return null;
  return { apiKey, model: (await getSetting("ai.model")).trim(), baseUrl: (env.OPENAI_BASE_URL?.trim() || "https://api.openai.com").replace(/\/+$/, "") };
}

export async function aiIsConfigured(env: Env = process.env): Promise<boolean> {
  return (await activeAiConfig(env)) !== null;
}

const TIMEOUT_MS = 90_000; // a fuller itinerary for a long trip takes the model longer than a city-tour draft

/** Ask the model for one JSON object. Throws a DomainError with a message the person can act on. */
export async function draftJson(input: { system: string; user: string }, env: Env = process.env, fetchImpl: Fetch = fetch): Promise<unknown> {
  const config = await activeAiConfig(env);
  if (!config) throw new DomainError("not_configured", "AI drafting is not set up. Head Office adds the OpenAI key in Settings > AI drafting.");
  let res: Response;
  try {
    res = await fetchImpl(`${config.baseUrl}/v1/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: "system", content: input.system },
          { role: "user", content: input.user },
        ],
        response_format: { type: "json_object" },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new DomainError("ai_unavailable", "OpenAI did not answer. Try again in a moment.");
  }
  if (res.status === 401 || res.status === 403) throw new DomainError("ai_key", "OpenAI refused the key. Check it in Settings > AI drafting (it needs Model capabilities set to Request).");
  if (res.status === 429) {
    const body = (await res.json().catch(() => null)) as { error?: { code?: string; type?: string } } | null;
    const why = `${body?.error?.code ?? ""} ${body?.error?.type ?? ""}`;
    if (/quota|credit/i.test(why)) throw new DomainError("ai_credits", "The OpenAI account has no credits left. Add credits under Billing at platform.openai.com, then try again.");
    throw new DomainError("ai_busy", "OpenAI is busy or this project's limit is reached. Try again in a minute, or raise the limit in OpenAI.");
  }
  if (!res.ok) throw new DomainError("ai_unavailable", `OpenAI could not draft this (error ${res.status}). Check the model name in Settings > AI drafting.`);
  const body = (await res.json().catch(() => null)) as { choices?: { message?: { content?: string | null } }[] } | null;
  const content = body?.choices?.[0]?.message?.content;
  if (!content) throw new DomainError("ai_empty", "OpenAI sent back nothing. Try again.");
  try {
    return JSON.parse(content);
  } catch {
    throw new DomainError("ai_format", "OpenAI's answer was not in the expected form. Try again.");
  }
}
