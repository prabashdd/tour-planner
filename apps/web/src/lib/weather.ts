/**
 * The weather in Colombo for the top bar (ADR 0070), from Open-Meteo, which needs no account or key. Only the coordinates of Colombo are sent: nothing about the
 * person, the company or a quotation leaves the system. The answer is kept for 20 minutes in the server's memory, so the bar does not call out on every page;
 * a slow or failed call shows nothing instead of holding the page up.
 */
export type Sky = "clear" | "night" | "partly" | "cloudy" | "fog" | "rain" | "storm";
export type Weather = { tempC: number; sky: Sky; label: string };

const URL_COLOMBO = "https://api.open-meteo.com/v1/forecast?latitude=6.9271&longitude=79.8612&current=temperature_2m,weather_code,is_day&timezone=Asia%2FColombo";
const KEEP_MS = 20 * 60 * 1000;
const WAIT_MS = 2500;

/** What a WMO weather code means for the pill: its picture and a few words. */
export function skyOf(code: number, isDay: boolean): { sky: Sky; label: string } {
  if (code === 0 || code === 1) return isDay ? { sky: "clear", label: "Clear" } : { sky: "night", label: "Clear night" };
  if (code === 2) return { sky: "partly", label: "Partly cloudy" };
  if (code === 3) return { sky: "cloudy", label: "Cloudy" };
  if (code === 45 || code === 48) return { sky: "fog", label: "Fog" };
  if (code >= 95) return { sky: "storm", label: "Thunderstorm" };
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return { sky: "rain", label: code >= 80 ? "Showers" : "Rain" };
  return { sky: "cloudy", label: "Cloudy" };
}

/** Read Open-Meteo's answer; null when it is not the shape expected, so a change on their side shows nothing rather than a wrong number. */
export function readWeather(body: unknown): Weather | null {
  const current = (body as { current?: { temperature_2m?: unknown; weather_code?: unknown; is_day?: unknown } } | null)?.current;
  const t = current?.temperature_2m;
  const code = current?.weather_code;
  if (typeof t !== "number" || !Number.isFinite(t) || typeof code !== "number") return null;
  return { tempC: Math.round(t), ...skyOf(code, current?.is_day !== 0) };
}

let kept: { at: number; value: Weather | null } | null = null;

export async function colomboWeather(now: number = Date.now()): Promise<Weather | null> {
  if (kept && now - kept.at < KEEP_MS) return kept.value;
  try {
    const res = await fetch(URL_COLOMBO, { signal: AbortSignal.timeout(WAIT_MS), cache: "no-store" });
    const value = res.ok ? readWeather(await res.json()) : null;
    kept = { at: now, value: value ?? kept?.value ?? null }; // a failed call keeps the last good reading for the next window
    if (!value) kept.at = now - KEEP_MS + 2 * 60 * 1000; // and is tried again in two minutes
    return kept.value;
  } catch {
    kept = { at: now - KEEP_MS + 2 * 60 * 1000, value: kept?.value ?? null };
    return kept.value;
  }
}
