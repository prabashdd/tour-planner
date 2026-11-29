/** Fixed security parameters. Values Head Office may tune (idle minutes, minimum password length) are settings. */
export const SESSION_COOKIE = "serene_session";

/** A session never lives longer than this, however active the user is. */
export const SESSION_ABSOLUTE_DAYS = 7;

/** Extend the idle timer at most this often, so a page view does not write to the database every time. Well under the shortest idle limit a Head Office user may set (5 minutes). */
export const SESSION_TOUCH_MINUTES = 1;

/** A password reset link works for this long, once. */
export const RESET_TOKEN_MINUTES = 60;

/** The cookie that holds a sign-in between the password and the authenticator code (ADR 0044), and how long that step may take. */
export const CHALLENGE_COOKIE = "serene_2fa";
export const CHALLENGE_MINUTES = 10;
/** Wrong codes allowed on one challenge; after that the person signs in again with the password. */
export const CHALLENGE_MAX_ATTEMPTS = 5;
/** What the authenticator app calls this account's entry. */
export const TOTP_ISSUER = "Serene Travels";

/** Attempt limits: [maximum attempts, window in seconds]. */
export const LIMITS = {
  loginPerIp: [30, 900],
  loginPerIdentifier: [8, 900],
  registerPerIp: [10, 3600],
  forgotPerIp: [10, 3600],
  forgotPerIdentifier: [3, 3600],
  resetPerIp: [20, 3600],
  changePasswordPerUser: [10, 900],
  codePerUser: [10, 900],
} as const satisfies Record<string, readonly [number, number]>;
