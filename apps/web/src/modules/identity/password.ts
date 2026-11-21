import { randomBytes, scrypt as scryptCallback, timingSafeEqual, type ScryptOptions } from "node:crypto";

/**
 * Password hashing with scrypt from Node's built-in crypto (memory-hard, no native dependency).
 * Stored as "scrypt$N$r$p$salt$hash" so the cost can be raised later and old hashes still verify.
 */
const KEY_LENGTH = 64;
// Interactive-login cost: about 100 ms and 32 MB per hash. Tests use a cheap setting (the cost is stored in each hash).
const COST = process.env.NODE_ENV === "test" ? { N: 1024, r: 8, p: 1 } : { N: 32768, r: 8, p: 1 };

function derive(password: string, salt: Buffer, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, KEY_LENGTH, options, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

function maxmem(N: number, r: number): number {
  return 128 * N * r * 2;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const { N, r, p } = COST;
  const key = await derive(password, salt, { N, r, p, maxmem: maxmem(N, r) });
  return ["scrypt", N, r, p, salt.toString("base64"), key.toString("base64")].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (![N, r, p].every(Number.isSafeInteger)) return false;
  const salt = Buffer.from(parts[4]!, "base64");
  const expected = Buffer.from(parts[5]!, "base64");
  try {
    const actual = await derive(password, salt, { N, r, p, maxmem: maxmem(N, r) });
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | undefined;

/** Spend the same time as a real check when the account does not exist, so response time does not reveal it. */
export async function verifyAgainstDummy(password: string): Promise<void> {
  dummyHash ??= hashPassword("not-a-real-password");
  await verifyPassword(password, await dummyHash);
}

export const PASSWORD_MAX_LENGTH = 128;

/** Returns a message when the password is not acceptable, or null. Length first (NIST), plus two obvious traps. */
export function checkPasswordPolicy(
  password: string,
  rules: { minLength: number; username?: string; email?: string },
): string | null {
  if (password.length < rules.minLength) return `Use at least ${rules.minLength} characters.`;
  if (password.length > PASSWORD_MAX_LENGTH) return `Use at most ${PASSWORD_MAX_LENGTH} characters.`;
  if (password.trim().length === 0) return "A password cannot be only spaces.";
  const lower = password.toLowerCase();
  if (rules.username && rules.username.length >= 3 && lower.includes(rules.username.toLowerCase())) {
    return "The password must not contain your username.";
  }
  const local = rules.email?.split("@")[0];
  if (local && local.length >= 4 && lower.includes(local.toLowerCase())) {
    return "The password must not contain the first part of your email.";
  }
  if (/^(.)\1+$/.test(password)) return "Choose a password that is not one repeated character.";
  return null;
}
