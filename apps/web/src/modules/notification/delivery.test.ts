import { describe, expect, it } from "vitest";
import { pickProvider, resendProvider } from "./delivery";

const message = { from: "Serene Travels <noreply@example.test>", replyTo: "info@example.test", to: "agent@example.test", subject: "Hello", text: "Body", idempotencyKey: "abc" };

function fakeFetch(respond: () => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return respond();
  }) as unknown as typeof fetch;
  return { impl, calls };
}

describe("resendProvider", () => {
  it("posts the message with the key, the idempotency key and the reply-to", async () => {
    const f = fakeFetch(() => Response.json({ id: "1" }));
    const result = await resendProvider("re_key", f.impl, "https://mail.example.test/").send(message);
    expect(result.ok).toBe(true);
    expect(f.calls[0]!.url).toBe("https://mail.example.test/emails");
    const headers = f.calls[0]!.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer re_key");
    expect(headers["Idempotency-Key"]).toBe("abc");
    expect(JSON.parse(String(f.calls[0]!.init.body))).toEqual({ from: message.from, to: ["agent@example.test"], subject: "Hello", text: "Body", reply_to: "info@example.test" });
  });

  it("leaves reply_to out when none is set", async () => {
    const f = fakeFetch(() => Response.json({ id: "1" }));
    await resendProvider("k", f.impl).send({ ...message, replyTo: null });
    expect(JSON.parse(String(f.calls[0]!.init.body))).not.toHaveProperty("reply_to");
  });

  it("a rejection (422) is final, with the provider's reason; a server error or rate limit is worth retrying", async () => {
    const reject = await resendProvider("k", fakeFetch(() => Response.json({ message: "The from domain is not verified." }, { status: 422 })).impl).send(message);
    expect(reject).toEqual({ ok: false, error: "HTTP 422: The from domain is not verified.", retry: false });
    expect(await resendProvider("k", fakeFetch(() => new Response("oops", { status: 503 })).impl).send(message)).toMatchObject({ ok: false, retry: true });
    expect(await resendProvider("k", fakeFetch(() => new Response("slow down", { status: 429 })).impl).send(message)).toMatchObject({ ok: false, retry: true });
  });

  it("a network failure is retried and never leaks the key", async () => {
    const down = (async () => {
      throw new Error("connect ECONNREFUSED with Bearer re_secret");
    }) as unknown as typeof fetch;
    const result = await resendProvider("re_secret", down).send(message);
    expect(result).toEqual({ ok: false, error: "Could not reach the email service.", retry: true });
  });
});

describe("pickProvider", () => {
  it("uses Resend only when the key and the sender address are both set", () => {
    expect(pickProvider({ RESEND_API_KEY: "k", EMAIL_FROM_ADDRESS: "a@example.test" }, "production")?.name).toBe("Resend");
    expect(pickProvider({ RESEND_API_KEY: "k" }, "production")).toBeNull();
    expect(pickProvider({ EMAIL_FROM_ADDRESS: "a@example.test" }, "uat")).toBeNull();
  });

  it("falls back to the Dev mailbox locally, and to nothing elsewhere", () => {
    expect(pickProvider({}, "local")?.name).toBe("Dev mailbox");
    expect(pickProvider({}, "production")).toBeNull();
  });
});
