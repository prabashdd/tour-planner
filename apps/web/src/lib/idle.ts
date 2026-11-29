/**
 * How long a person has been idle, against the limit Head Office set (Settings > Sign-in and access; ADR 0060). Pure, so the rule is tested without a browser.
 * `warn` is the stretch before the limit in which the person is told they are about to be signed out.
 */
export type IdleStatus = "active" | "warn" | "out";

export function idleStatus(idleMs: number, limitMs: number, warnMs: number): IdleStatus {
  if (idleMs >= limitMs) return "out";
  if (idleMs >= limitMs - warnMs) return "warn";
  return "active";
}

/** Whole seconds left before sign-out (never below zero). */
export function secondsLeft(idleMs: number, limitMs: number): number {
  return Math.max(0, Math.ceil((limitMs - idleMs) / 1000));
}
