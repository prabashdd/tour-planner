import { describe, expect, it } from "vitest";
import { base32Decode, base32Encode, checkCode, codeAt, newTotpSecret, otpauthUrl, stepAt } from "./totp";

// RFC 6238 appendix B: the SHA-1 secret is the ASCII text "12345678901234567890"; the RFC lists 8 digits, we use the last 6.
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890"));
const RFC_VECTORS: [number, string][] = [
  [59, "287082"],
  [1111111109, "081804"],
  [1111111111, "050471"],
  [1234567890, "005924"],
  [2000000000, "279037"],
];

describe("TOTP (RFC 6238)", () => {
  it("makes the codes in the RFC test vectors", () => {
    for (const [seconds, code] of RFC_VECTORS) expect(codeAt(RFC_SECRET, stepAt(new Date(seconds * 1000)))).toBe(code);
  });

  it("encodes and decodes base32, ignoring spaces and case", () => {
    expect(base32Encode(Buffer.from("foobar"))).toBe("MZXW6YTBOI");
    expect(base32Decode("mzxw 6ytb-oi").toString()).toBe("foobar");
    expect(() => base32Decode("not*base32")).toThrow();
    const secret = newTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Encode(base32Decode(secret))).toBe(secret);
  });

  it("accepts the current code and one step either side, nothing else", () => {
    const at = new Date(1111111111 * 1000);
    const now = stepAt(at);
    expect(checkCode(RFC_SECRET, "050471", at, null)).toBe(now);
    expect(checkCode(RFC_SECRET, "050 471", at, null)).toBe(now); // as the app shows it, with a space
    expect(checkCode(RFC_SECRET, codeAt(RFC_SECRET, now - 1), at, null)).toBe(now - 1);
    expect(checkCode(RFC_SECRET, codeAt(RFC_SECRET, now + 1), at, null)).toBe(now + 1);
    expect(checkCode(RFC_SECRET, codeAt(RFC_SECRET, now - 2), at, null)).toBeNull();
    expect(checkCode(RFC_SECRET, "000000", at, null)).toBeNull();
    for (const bad of ["", "12345", "1234567", "abcdef", "05047a"]) expect(checkCode(RFC_SECRET, bad, at, null)).toBeNull();
  });

  it("refuses a code from a step that was already used", () => {
    const at = new Date(1111111111 * 1000);
    const now = stepAt(at);
    expect(checkCode(RFC_SECRET, "050471", at, now - 1)).toBe(now);
    expect(checkCode(RFC_SECRET, "050471", at, now)).toBeNull();
    expect(checkCode(RFC_SECRET, codeAt(RFC_SECRET, now - 1), at, now)).toBeNull();
  });

  it("builds the address an authenticator app reads", () => {
    const url = new URL(otpauthUrl({ secret: "ABCDEFGH", account: "senakad", issuer: "Serene Travels" }));
    expect(url.protocol).toBe("otpauth:");
    expect(url.host).toBe("totp");
    expect(decodeURIComponent(url.pathname)).toBe("/Serene Travels:senakad");
    expect(url.searchParams.get("secret")).toBe("ABCDEFGH");
    expect(url.searchParams.get("issuer")).toBe("Serene Travels");
    expect(url.searchParams.get("digits")).toBe("6");
    expect(url.searchParams.get("period")).toBe("30");
  });
});
