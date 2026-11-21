/**
 * Secret settings (third-party API keys Head Office pastes into Settings): encrypted at rest with AES-256-GCM under a master key
 * held in the environment (SETTINGS_ENCRYPTION_KEY, 32 random bytes as base64), so a copy of the database alone does not reveal
 * them. The master key itself is the one secret that stays in the environment (ADR 0010).
 *
 * A stored secret looks like "v1.<iv>.<tag>.<ciphertext>" (base64url). Never log, return to a page, or audit the plain value.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

type Env = Record<string, string | undefined>;

export const SECRET_KEY_ENV = "SETTINGS_ENCRYPTION_KEY";

function masterKey(env: Env): Buffer | null {
  const raw = env[SECRET_KEY_ENV]?.trim();
  if (!raw) return null;
  const key = Buffer.from(raw, "base64");
  return key.length === 32 ? key : null;
}

/** Secrets can be saved and read only when the master key is set (and is 32 bytes). */
export function secretsAvailable(env: Env = process.env): boolean {
  return masterKey(env) !== null;
}

export function encryptSecret(plain: string, env: Env = process.env): string {
  const key = masterKey(env);
  if (!key) throw new Error(`${SECRET_KEY_ENV} is not set`);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

/** The plain secret, or null when the master key is missing or changed, or the value was tampered with. */
export function decryptSecret(stored: unknown, env: Env = process.env): string | null {
  const key = masterKey(env);
  if (!key || typeof stored !== "string") return null;
  const [version, iv, tag, body] = stored.split(".");
  if (version !== "v1" || !iv || !tag || !body) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** What a page may show of a secret: the last four characters. */
export function secretHint(plain: string): string {
  return plain.length > 8 ? `…${plain.slice(-4)}` : "…";
}
