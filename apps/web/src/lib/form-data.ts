/** Reading typed values out of a submitted form. Blank numbers become null; a checkbox is true only when ticked. */
import { toFormState, type FormState } from "./form-state";

export const str = (fd: FormData, name: string): string => {
  const v = fd.get(name);
  return typeof v === "string" ? v : "";
};

export const bool = (fd: FormData, name: string): boolean => fd.get(name) === "on";

/** A whole number, or null when blank. Anything else comes back as NaN so validation can report it. */
export const intOrNull = (fd: FormData, name: string): number | null => {
  const v = str(fd, name).trim();
  return v === "" ? null : /^-?\d+$/.test(v) ? Number(v) : Number.NaN;
};

export const numOrNull = (fd: FormData, name: string): number | null => {
  const v = str(fd, name).trim().replace(/,/g, "");
  return v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : Number.NaN;
};

/** Every value of a repeated field (checkbox group) as numbers. */
export const ids = (fd: FormData, name: string): number[] =>
  fd
    .getAll(name)
    .filter((v): v is string => typeof v === "string" && /^\d+$/.test(v))
    .map(Number);

/** toFormState that also keeps repeated fields (checkbox groups) so the form can show them again after an error. */
export function errorState(error: unknown, fd: FormData, multi: readonly string[] = []): FormState {
  const state = toFormState(error, fd);
  if (state.values) {
    for (const name of multi) state.values[name] = fd.getAll(name).filter((v): v is string => typeof v === "string").join(",");
  }
  return state;
}

/** A positive integer id from a hidden field, or null for "new". */
export const idOrNull = (fd: FormData, name = "id"): number | null => {
  const n = intOrNull(fd, name);
  return n === null || Number.isNaN(n) || n < 1 ? null : n;
};
