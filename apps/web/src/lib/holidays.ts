/**
 * Sri Lanka's public holidays (ADR 0070, 0071), for the date strip and the Poya pill in the top bar. The office supplied the list: the gazetted public holidays,
 * Poya days included, by name and date. Each is one day. A Poya day is a public holiday on which licensed bars are closed and many places shut.
 *
 * 2026 is the office's own list. 2027 was added from publicholidays.lk (2026-12-14), with the names written the way the 2026 list writes them; check it
 * against the gazette when that is published. Until a year is added the strip says so for any date in it instead of showing it as a day with no holiday,
 * and the Poya pill does not show. Add the next year's list here and move `HOLIDAYS_THROUGH` on.
 */
export type HolidayKind = "poya" | "public";
export type Holiday = { date: string; name: string; kind: HolidayKind };

/** The last day the list is complete for. A date after it is "not added yet", not "no holiday". */
export const HOLIDAYS_THROUGH = "2027-12-31";

const RAW: readonly (readonly [string, string])[] = [
  ["2026-01-03", "Duruthu Full Moon Poya Day"],
  ["2026-01-15", "Tamil Thai Pongal Day"],
  ["2026-02-01", "Nawam Full Moon Poya Day"],
  ["2026-02-04", "Independence Day"],
  ["2026-02-15", "Maha Sivarathri Day"],
  ["2026-03-02", "Madin Full Moon Poya Day"],
  ["2026-03-21", "Id-Ul-Fitr (Ramazan Festival Day)"],
  ["2026-04-01", "Bak Full Moon Poya Day"],
  ["2026-04-03", "Good Friday"],
  ["2026-04-13", "Day prior to Sinhala & Tamil New Year Day"],
  ["2026-04-14", "Sinhala & Tamil New Year Day"],
  ["2026-05-01", "May Day (International Workers’ Day)"],
  ["2026-05-28", "Id-Ul-Alha (Hadji Festival Day)"],
  ["2026-05-30", "Vesak Full Moon Poya Day"],
  ["2026-05-31", "Day following Vesak Full Moon Poya Day"],
  ["2026-06-29", "Poson Full Moon Poya Day"],
  ["2026-07-29", "Esala Full Moon Poya Day"],
  ["2026-08-26", "Milad-Un-Nabi (Holy Prophet’s Birthday)"],
  ["2026-08-27", "Nikini Full Moon Poya Day"],
  ["2026-09-26", "Binara Full Moon Poya Day"],
  ["2026-10-25", "Vap Full Moon Poya Day"],
  ["2026-11-08", "Deepavali Festival Day"],
  ["2026-11-24", "Il Full Moon Poya Day"],
  ["2026-12-23", "Unduvap Full Moon Poya Day"],
  ["2026-12-25", "Christmas Day"],
  ["2027-01-15", "Tamil Thai Pongal Day"],
  ["2027-01-22", "Duruthu Full Moon Poya Day"],
  ["2027-02-04", "Independence Day"],
  ["2027-02-20", "Nawam Full Moon Poya Day"],
  ["2027-03-06", "Maha Sivarathri Day"],
  ["2027-03-10", "Id-Ul-Fitr (Ramazan Festival Day)"],
  ["2027-03-21", "Madin Full Moon Poya Day"],
  ["2027-03-26", "Good Friday"],
  ["2027-04-13", "Day prior to Sinhala & Tamil New Year Day"],
  ["2027-04-14", "Sinhala & Tamil New Year Day"],
  ["2027-04-20", "Bak Full Moon Poya Day"],
  ["2027-05-01", "May Day (International Workers’ Day)"],
  ["2027-05-17", "Id-Ul-Alha (Hadji Festival Day)"],
  ["2027-05-20", "Vesak Full Moon Poya Day"],
  ["2027-05-21", "Day following Vesak Full Moon Poya Day"],
  ["2027-06-18", "Poson Full Moon Poya Day"],
  ["2027-07-18", "Esala Full Moon Poya Day"],
  ["2027-08-15", "Milad-Un-Nabi (Holy Prophet’s Birthday)"],
  ["2027-08-16", "Nikini Full Moon Poya Day"],
  ["2027-09-15", "Binara Full Moon Poya Day"],
  ["2027-10-15", "Vap Full Moon Poya Day"],
  ["2027-10-28", "Deepavali Festival Day"],
  ["2027-11-13", "Il Full Moon Poya Day"],
  ["2027-12-13", "Unduvap Full Moon Poya Day"],
  ["2027-12-25", "Christmas Day"],
];

/** A Full Moon Poya day itself; "Day following Vesak Full Moon Poya Day" is a holiday of its own and is not one. */
const isPoya = (name: string) => /Full Moon Poya Day$/.test(name) && !name.startsWith("Day following");

export const HOLIDAYS: readonly Holiday[] = RAW.map(([date, name]) => ({ date, name, kind: isPoya(name) ? ("poya" as const) : ("public" as const) }));

const addDay = (iso: string): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/** The date now in Colombo, as YYYY-MM-DD (the day Sri Lanka is on, whatever the server's own clock says). */
export function colomboToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** The holidays on a date (usually none, or one). */
export function holidaysOn(iso: string): Holiday[] {
  return HOLIDAYS.filter((h) => h.date === iso);
}

/** "Il" for "Il Full Moon Poya Day". */
export const poyaShortName = (name: string): string => name.replace(/ Full Moon Poya Day$/, "");

/** "Poya today" or "Poya tomorrow" for the given Colombo date, else null: the day before is shown too, because that is when a trip is planned around it. */
export function poyaNotice(today: string): { when: "today" | "tomorrow"; name: string } | null {
  const now = holidaysOn(today).find((h) => h.kind === "poya");
  if (now) return { when: "today", name: poyaShortName(now.name) };
  const next = holidaysOn(addDay(today)).find((h) => h.kind === "poya");
  return next ? { when: "tomorrow", name: poyaShortName(next.name) } : null;
}
