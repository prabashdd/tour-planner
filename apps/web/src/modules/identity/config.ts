/** Fixed security parameters. Values Head Office may tune (idle hours, minimum password length) are settings. */
export const SESSION_COOKIE = "serene_session";

/** A session never lives longer than this, however active the user is. */
export const SESSION_ABSOLUTE_DAYS = 7;

/** Extend the idle timer at most this often, so a page view does not write to the database every time. */
export const SESSION_TOUCH_MINUTES = 10;

/** A password reset link works for this long, once. */
export const RESET_TOKEN_MINUTES = 60;

/** Attempt limits: [maximum attempts, window in seconds]. */
export const LIMITS = {
  loginPerIp: [30, 900],
  loginPerIdentifier: [8, 900],
  registerPerIp: [10, 3600],
  forgotPerIp: [10, 3600],
  forgotPerIdentifier: [3, 3600],
  resetPerIp: [20, 3600],
  changePasswordPerUser: [10, 900],
} as const satisfies Record<string, readonly [number, number]>;
