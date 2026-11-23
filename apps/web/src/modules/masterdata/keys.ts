/**
 * The normal form shared by the legacy import and the Google Sheet sync, so a hotel, room or period that came from the
 * old system is recognised when the sheet lists it later (and is updated instead of duplicated).
 */

const squash = (value: string) => value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

/** Normal form of a name used to match sheet rows to hotels, rooms, periods and nationalities. */
export function normalName(value: string): string {
  return squash(value);
}
