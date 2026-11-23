import { describe, expect, it, vi } from "vitest";
import { isDomainError } from "@/modules/shared";

vi.mock("@/modules/settings/server", () => ({
  getSetting: async (key: string) => (key === "ai.model" ? " gpt-test " : true),
  getSecret: async () => "sk-test",
}));

import { draftJson } from "./openai";

const reply = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
const ok = (content: string | null) => reply(200, { choices: [{ message: { content } }] });
const message = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    if (isDomainError(e)) return e.message;
    throw e;
  }
  throw new Error("expected a failure");
};

describe("drafting with OpenAI", () => {
  it("sends the key, the trimmed model and both messages, and returns the JSON the model wrote", async () => {
    const f = vi.fn(ok('{"intro":"Hello"}'));
    expect(await draftJson({ system: "S", user: "U" }, {}, f as unknown as typeof fetch)).toEqual({ intro: "Hello" });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer sk-test");
    expect(JSON.parse(init.body as string)).toMatchObject({ model: "gpt-test", messages: [{ role: "system", content: "S" }, { role: "user", content: "U" }], response_format: { type: "json_object" } });
  });

  it("says what is wrong in words a person can act on", async () => {
    expect(await message(draftJson({ system: "", user: "" }, {}, reply(401, {})))).toContain("refused the key");
    expect(await message(draftJson({ system: "", user: "" }, {}, reply(429, { error: { type: "insufficient_quota", code: "credit_balance_exhausted" } })))).toContain("no credits left");
    expect(await message(draftJson({ system: "", user: "" }, {}, reply(429, { error: { type: "requests", code: "rate_limit_exceeded" } })))).toContain("busy");
    expect(await message(draftJson({ system: "", user: "" }, {}, reply(404, {})))).toContain("model name");
    expect(await message(draftJson({ system: "", user: "" }, {}, ok(null)))).toContain("nothing");
    expect(await message(draftJson({ system: "", user: "" }, {}, ok("not json")))).toContain("expected form");
    const down = (async () => {
      throw new Error("network");
    }) as unknown as typeof fetch;
    expect(await message(draftJson({ system: "", user: "" }, {}, down))).toContain("did not answer");
  });
});
