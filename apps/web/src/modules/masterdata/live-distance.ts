/**
 * Live road distance between two destinations, asked of Google (Routes API) when a Planner presses "Find live".
 *
 * A suggestion only: the figure comes back to the screen and is used only if the person puts it in a field. It is never
 * written to master data or to a quotation by this code, and nothing is cached (Google's terms limit keeping its results), so
 * every press is one billed request. Off until a Routes API key is set (Settings > Google services), and Head Office can switch it
 * off there. A small per-person limit keeps a stuck button from running up the bill.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { getSecret, getSetting } from "@/modules/settings/server";
import { getDb } from "@/modules/shared/server";
import { destination } from "./schema";

type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;

export type RoutesConfig = { apiKey: string; baseUrl: string };

export type LiveDistance =
  | { ok: true; km: number; minutes: number | null; from: string; to: string; token: string }
  | { ok: false; reason: "off" | "limit" | "unknown_place" | "not_found" | "unavailable"; message: string };

/** The API key from the environment (and, for tests, a base address), or null: the fallback when no key is saved in Settings. */
export function routesConfig(env: Env = process.env): RoutesConfig | null {
  const apiKey = env.GOOGLE_ROUTES_API_KEY?.trim();
  if (!apiKey) return null;
  return { apiKey, baseUrl: (env.GOOGLE_ROUTES_BASE_URL?.trim() || "https://routes.googleapis.com").replace(/\/+$/, "") };
}

/**
 * The key and base address when live distances are switched on AND a key is set (Settings > Google services, or the environment
 * variable as a fallback), otherwise null.
 */
export async function activeRoutesConfig(env: Env = process.env): Promise<RoutesConfig | null> {
  if (!(await getSetting("system.live_distances_enabled"))) return null;
  const apiKey = await getSecret("google.routes_api_key", env);
  if (!apiKey) return null;
  return { apiKey, baseUrl: (env.GOOGLE_ROUTES_BASE_URL?.trim() || "https://routes.googleapis.com").replace(/\/+$/, "") };
}

// ---- a signed answer: the only way a figure typed nowhere can reach a quotation -------------------------------------------------

const TOKEN_LIFE_MS = 24 * 60 * 60 * 1000;

function signingKey(env: Env): string {
  // The master key for secrets when it is set, otherwise the database address: both stay on the server.
  return `live-distance-v1|${env.SETTINGS_ENCRYPTION_KEY ?? env.DATABASE_URL ?? ""}`;
}

function mac(fromId: number, toId: number, km: number, at: number, env: Env): string {
  return createHmac("sha256", signingKey(env)).update(`${fromId}|${toId}|${km}|${at}`).digest("base64url");
}

/** A receipt for Google's answer, so the quotation can tell a distance Google gave from one somebody typed. */
export function signLiveDistance(fromId: number, toId: number, km: number, env: Env = process.env, now = Date.now()): string {
  return `${now}.${mac(fromId, toId, km, now, env)}`;
}

/** True when `token` was issued by this server for exactly this drive and distance, within the last day. */
export function verifyLiveDistance(token: string, fromId: number, toId: number, km: number, env: Env = process.env, now = Date.now()): boolean {
  const [at, given] = token.split(".");
  const when = Number(at);
  if (!given || !Number.isFinite(when) || now - when > TOKEN_LIFE_MS || when - now > 60_000) return false;
  const want = Buffer.from(mac(fromId, toId, km, when, env));
  const have = Buffer.from(given);
  return want.length === have.length && timingSafeEqual(want, have);
}

// ---- a per-person limit: 30 lookups in ten minutes ----------------------------------------------------------------

const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 30;
const recent = new Map<string, number[]>();

function takeSlot(who: string, now = Date.now()): boolean {
  const times = (recent.get(who) ?? []).filter((t) => now - t < WINDOW_MS);
  if (times.length >= MAX_PER_WINDOW) {
    recent.set(who, times);
    return false;
  }
  times.push(now);
  recent.set(who, times);
  return true;
}

/** Test hook. */
export function forgetLiveDistanceLimits(): void {
  recent.clear();
}

/** How Google should read a destination: places named only by what they are get their full name. */
export function placeQuery(name: string): string {
  const n = name.trim();
  if (/^airport$/i.test(n) || /bandaranaike international airport/i.test(n)) return "Bandaranaike International Airport, Katunayake, Sri Lanka";
  return `${n}, Sri Lanka`;
}

/** Parse the Routes API's answer: metres and a duration like "9150s". */
export function parseRoute(body: unknown): { km: number; minutes: number | null } | null {
  const route = (body as { routes?: { distanceMeters?: number; duration?: string }[] })?.routes?.[0];
  if (!route || typeof route.distanceMeters !== "number" || route.distanceMeters < 0) return null;
  const seconds = typeof route.duration === "string" ? Number.parseFloat(route.duration) : NaN;
  return { km: Math.round(route.distanceMeters / 100) / 10, minutes: Number.isFinite(seconds) ? Math.round(seconds / 60) : null };
}

export async function askRoutes(from: string, to: string, config: RoutesConfig, fetchImpl: Fetch = fetch): Promise<{ km: number; minutes: number | null } | null | "unavailable"> {
  let response: Response;
  try {
    response = await fetchImpl(`${config.baseUrl}/directions/v2:computeRoutes`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": config.apiKey, "X-Goog-FieldMask": "routes.distanceMeters,routes.duration" },
      body: JSON.stringify({ origin: { address: placeQuery(from) }, destination: { address: placeQuery(to) }, travelMode: "DRIVE", routingPreference: "TRAFFIC_UNAWARE", units: "METRIC", regionCode: "LK" }),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
  } catch {
    return "unavailable";
  }
  if (response.status === 404 || response.status === 400) return null; // a place Google could not find, or no road between them
  if (!response.ok) return "unavailable";
  return parseRoute(await response.json());
}

/** The road distance between two destinations on Google, for the person (`who`) who asked. */
export async function liveDistance(fromId: number, toId: number, who: string, env: Env = process.env, fetchImpl: Fetch = fetch): Promise<LiveDistance> {
  const config = await activeRoutesConfig(env);
  if (!config) return { ok: false, reason: "off", message: "Live distances are not switched on." };
  if (!Number.isInteger(fromId) || !Number.isInteger(toId) || fromId < 1 || toId < 1 || fromId === toId) return { ok: false, reason: "unknown_place", message: "Choose two different places." };
  const db = getDb();
  const [a] = await db.select({ name: destination.name }).from(destination).where(eq(destination.id, fromId)).limit(1);
  const [b] = await db.select({ name: destination.name }).from(destination).where(eq(destination.id, toId)).limit(1);
  if (!a || !b) return { ok: false, reason: "unknown_place", message: "One of those places no longer exists." };
  if (!takeSlot(who)) return { ok: false, reason: "limit", message: "That is a lot of live lookups in a short time. Wait a few minutes and try again." };
  const found = await askRoutes(a.name, b.name, config, fetchImpl);
  if (found === "unavailable") return { ok: false, reason: "unavailable", message: "Google could not be reached just now. Try again in a moment." };
  if (!found) return { ok: false, reason: "not_found", message: `Google found no road route between ${a.name} and ${b.name}.` };
  return { ok: true, km: found.km, minutes: found.minutes, from: a.name, to: b.name, token: signLiveDistance(fromId, toId, found.km, env) };
}
