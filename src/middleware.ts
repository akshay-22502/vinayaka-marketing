import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  ACTIVITY_COOKIE,
  activityCookieOptions,
  IDLE_LOGIN_PATH,
  IDLE_SIGNED_OUT_HEADER,
  isIdle,
  isPrefetch,
} from "@/lib/admin/idle";
import { supabaseCookieOptions, supabasePublicConfig } from "@/lib/supabase/config";

type CookieToSet = { name: string; value: string; options?: Parameters<NextResponse["cookies"]["set"]>[2] };

/**
 * Keeps the admin's Supabase session fresh, and ends it after an hour without activity.
 *
 * Fresh: the access token lasts an hour; on a request after that, this refreshes it and writes
 * the new cookies to both the request (so the page being rendered sees them) and the response
 * (so the browser keeps them). Server Components cannot write cookies themselves.
 *
 * Idle: the time of each admin request is kept in a cookie (see src/lib/admin/idle.ts). When a
 * request comes more than an hour after the last one, the session is signed out here, before
 * the page runs. A page load is sent straight to the login page, with a note saying why. Other
 * requests (Server Actions) go on without the session, and `requireAdmin()` sends them to the
 * same place; the redirect is not done here for those because an action expects its own answer.
 * Prefetches do not count as activity.
 *
 * It does not decide who may enter: `requireAdmin()` does that in each page and action. And it
 * only runs for /admin, the buyer portal /portal and the supplier portal /supplier (see the matcher). Public pages must stay static, so they must never go
 * through here.
 */
export async function middleware(request: NextRequest) {
  const { url, anonKey } = supabasePublicConfig();
  const { secure } = supabaseCookieOptions();
  const toSet = new Map<string, CookieToSet>();
  const extraHeaders: Record<string, string> = {};

  const supabase = createServerClient(url, anonKey, {
    cookieOptions: { secure },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const cookie of cookiesToSet) {
          request.cookies.set(cookie.name, cookie.value);
          toSet.set(cookie.name, cookie);
        }
        // Responses that carry session cookies must not be cached by a CDN or proxy.
        Object.assign(extraHeaders, headers);
      },
    },
  });

  // Verifies the token with Supabase Auth and refreshes it when it has expired.
  // getUser(), not getSession(): the session cookie alone proves nothing.
  const { data } = await supabase.auth.getUser();
  const now = Date.now();
  const requestHeaders = new Headers();
  let idleSignedOut = false;

  // The hour-idle sign-out is for the admin only. Portal pages just get their session refreshed.
  const adminPath = request.nextUrl.pathname.startsWith("/admin");

  if (data.user && adminPath) {
    if (isIdle(request.cookies.get(ACTIVITY_COOKIE)?.value, now)) {
      // "local" ends this session only, not the admin's sessions on other devices.
      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
      // signOut() keeps the cookies when it cannot reach Supabase; drop them anyway, so the
      // page cannot use the session either way.
      for (const { name } of request.cookies.getAll()) {
        if (name.startsWith("sb-")) {
          request.cookies.delete(name);
          toSet.set(name, { name, value: "", options: { path: "/", maxAge: 0 } });
        }
      }
      request.cookies.delete(ACTIVITY_COOKIE);
      toSet.set(ACTIVITY_COOKIE, { name: ACTIVITY_COOKIE, value: "", options: { path: "/admin", maxAge: 0 } });
      extraHeaders["cache-control"] = "private, no-cache, no-store, must-revalidate, max-age=0";
      idleSignedOut = true;
    } else if (!isPrefetch(request.headers)) {
      toSet.set(ACTIVITY_COOKIE, {
        name: ACTIVITY_COOKIE,
        value: String(now),
        options: activityCookieOptions(secure),
      });
    }
  }

  // Copy the request headers only now, after the cookie changes above have been made to them.
  for (const [key, value] of request.headers) requestHeaders.set(key, value);
  requestHeaders.delete(IDLE_SIGNED_OUT_HEADER);
  if (idleSignedOut) requestHeaders.set(IDLE_SIGNED_OUT_HEADER, "1");

  // A page load gets the redirect here, not from the page: when a page redirects, Next.js copies
  // these cookies onto its answer a second time without their Max-Age, which leaves them behind
  // as empty cookies (harmless, but untidy).
  const redirectHere = idleSignedOut && request.method === "GET" && request.nextUrl.pathname !== "/admin/login";
  const response = redirectHere
    ? NextResponse.redirect(new URL(IDLE_LOGIN_PATH, request.url))
    : NextResponse.next({ request: { headers: requestHeaders } });
  for (const { name, value, options } of toSet.values()) response.cookies.set(name, value, options);
  for (const [key, value] of Object.entries(extraHeaders)) response.headers.set(key, value);
  return response;
}

export const config = {
  matcher: ["/admin/:path*", "/portal/:path*", "/supplier/:path*"],
};
