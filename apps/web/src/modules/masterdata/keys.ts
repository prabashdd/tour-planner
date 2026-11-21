/**
 * Stable keys shared by the legacy import and the Google Sheet sync, so a contract that came from the old system is
 * recognised when the sheet lists it later (and is updated instead of duplicated).
 */

const squash = (value: string) => value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

/** "<hotel>|<contract>" in a normal form: case, spacing and accents-composition do not matter. */
export function contractKey(propertyName: string, contractName: string): string {
  return `${squash(propertyName)}|${squash(contractName)}`;
}

/** Normal form of a name used to match sheet rows to hotels, rooms, periods and nationalities. */
export function normalName(value: string): string {
  return squash(value);
}
