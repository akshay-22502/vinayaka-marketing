/**
 * Signing the admin out after an hour without activity.
 *
 * Two halves share these values:
 *  - The middleware keeps a cookie with the time of the admin's last request. On a request that
 *    comes more than IDLE_TIMEOUT_MS after it, it ends the Supabase session before the page runs,
 *    so `requireAdmin()` sends the visitor to the login page.
 *  - `IdleSignOut` (in the admin layout) watches taps, typing and scrolling. While the admin is
 *    active it tells the server every few minutes (so a long form is not lost), and once the page
 *    has been idle for the hour it goes to the login page by itself, so an unattended phone or
 *    laptop does not keep showing admin data.
 *
 * This file is imported by the middleware and by a client component, so it must stay free of
 * server-only and browser-only code.
 */

/** How long the admin may be idle before being signed out. */
export const IDLE_TIMEOUT_MS = 60 * 60 * 1000;

/** The cookie that holds the time of the last admin request, in milliseconds since 1970. */
export const ACTIVITY_COOKIE = "tt-admin-last-active";

/**
 * How long the browser keeps the activity cookie. Much longer than the timeout on purpose: if
 * the browser dropped it after an hour, an idle session would look like one that has never had
 * the cookie, and those are let in (see `isIdle`).
 */
export const ACTIVITY_COOKIE_MAX_AGE_S = 60 * 60 * 24 * 400;

/** Where `requireAdmin()` sends someone the middleware has just signed out for being idle. */
export const IDLE_LOGIN_PATH = "/admin/login?error=idle";

/** Request header the middleware adds when it has just signed the admin out for being idle. */
export const IDLE_SIGNED_OUT_HEADER = "x-tt-idle-signed-out";

/** While active, the browser tells the server at most this often. */
export const KEEP_ALIVE_INTERVAL_MS = 5 * 60 * 1000;

/** localStorage key with the last activity in any admin tab, so one busy tab keeps the others. */
export const ACTIVITY_STORAGE_KEY = "tt-admin-last-active";

/** Cookie settings for the activity cookie (the value is the time, as a string). */
export function activityCookieOptions(secure: boolean) {
  return {
    httpOnly: true,
    secure,
    sameSite: "lax" as const,
    path: "/admin",
    maxAge: ACTIVITY_COOKIE_MAX_AGE_S,
  };
}

/**
 * Whether a session whose last activity is `cookieValue` has been idle too long at `now`.
 *
 * A missing or unreadable cookie is not idle: it starts the clock instead. That covers the
 * sessions that were already open when this shipped. A time in the future (a skewed clock) is
 * treated the same way.
 */
export function isIdle(cookieValue: string | undefined, now: number): boolean {
  if (!cookieValue) return false;
  const last = Number(cookieValue);
  if (!Number.isFinite(last) || last <= 0) return false;
  return now - last > IDLE_TIMEOUT_MS;
}

/**
 * Whether a request is a Next.js prefetch. The router fetches pages a link points at before
 * anyone taps them; that is not the admin doing something, so it must not reset the clock.
 */
export function isPrefetch(headers: Headers): boolean {
  return (
    headers.get("next-router-prefetch") === "1" ||
    headers.get("purpose") === "prefetch" ||
    headers.get("sec-purpose")?.includes("prefetch") === true
  );
}
