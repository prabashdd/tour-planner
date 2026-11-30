import { colomboToday, poyaNotice } from "@/lib/holidays";
import { colomboWeather, type Sky } from "@/lib/weather";
import { Icon } from "./icons";

const PILL = "hidden items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-bold xl:inline-flex";

/**
 * A pill in the top bar when today (or tomorrow) in Colombo is a Full Moon Poya day: a public holiday, when licensed bars are closed and many places shut
 * (ADR 0070). Nothing is shown on other days.
 */
export function PoyaPill() {
  const notice = poyaNotice(colomboToday());
  if (!notice) return null;
  const today = notice.when === "today";
  return (
    <span
      className={`${PILL} ${today ? "bg-status-progress-bg text-status-progress-fg" : "bg-status-draft-bg text-status-draft-fg"}`}
      title={`${notice.name} Full Moon Poya ${today ? "day is today" : "day is tomorrow"}. It is a public holiday in Sri Lanka: licensed bars are closed and many places shut.`}
    >
      <Icon name="poya" className="h-4 w-4" />
      {today ? `Poya day · ${notice.name}` : "Poya tomorrow"}
    </span>
  );
}

const SKY_ICON: Record<Sky, "sun" | "moon" | "cloud" | "rain" | "bolt"> = { clear: "sun", night: "moon", partly: "cloud", cloudy: "cloud", fog: "cloud", rain: "rain", storm: "bolt" };

/** The temperature and sky in Colombo, now. Nothing is shown when the weather service does not answer. */
export async function WeatherPill() {
  const w = await colomboWeather();
  if (!w) return null;
  return (
    <span className={`${PILL} bg-status-completed-bg text-status-completed-fg`} title={`${w.label} in Colombo, ${w.tempC}°C right now`}>
      <Icon name={SKY_ICON[w.sky]} className="h-4 w-4" />
      {w.tempC}°C Colombo
    </span>
  );
}
