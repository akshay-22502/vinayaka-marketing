import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDLE_TIMEOUT_MS, isIdle, isPrefetch } from "@/lib/admin/idle";

// The one-hour idle sign-out: the rule itself, and the middleware that applies it, against a
// fake Supabase client. The browser half (IdleSignOut) and the real cookies are covered in
// tests/e2e/admin-auth.spec.ts.

type Fake = {
  user: { id: string } | null;
  signOut: ReturnType<typeof vi.fn>;
};
const fake: Fake = { user: null, signOut: vi.fn() };

vi.mock("@/lib/supabase/config", () => ({
  supabasePublicConfig: () => ({ url: "https://example.supabase.co", anonKey: "anon" }),
  supabaseCookieOptions: () => ({ secure: true }),
}));
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: fake.user }, error: null }),
      signOut: fake.signOut,
    },
  }),
}));

const { middleware } = await import("@/middleware");

const NOW = Date.UTC(2026, 10, 28, 12, 0, 0);
const SESSION = "sb-abc-auth-token=base64-xyz";

function request(cookie: string, headers: Record<string, string> = {}, method = "GET") {
  return new NextRequest("https://www.terratechbharat.com/admin/buyers", { method, headers: { cookie, ...headers } });
}

/** The cookie the response sets for `name`, as "value; attributes" text, or undefined. */
function setCookie(response: Response, name: string): string | undefined {
  return response.headers.getSetCookie().find((line) => line.startsWith(`${name}=`));
}

/** What the page will see: Next passes the overridden request headers in these. */
function pageHeader(response: Response, name: string): string | null {
  return response.headers.get(`x-middleware-request-${name}`);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  fake.user = null;
  fake.signOut = vi.fn(async () => ({ error: null }));
});

describe("isIdle", () => {
  it("is idle only after more than an hour", () => {
    expect(isIdle(String(NOW - IDLE_TIMEOUT_MS), NOW)).toBe(false);
    expect(isIdle(String(NOW - IDLE_TIMEOUT_MS - 1), NOW)).toBe(true);
    expect(isIdle(String(NOW - 5 * 60 * 1000), NOW)).toBe(false);
  });

  it("starts the clock instead of signing out when there is no usable time", () => {
    for (const value of [undefined, "", "soon", "-5", "0"]) expect(isIdle(value, NOW)).toBe(false);
    expect(isIdle(String(NOW + 60_000), NOW)).toBe(false);
  });
});

describe("isPrefetch", () => {
  it("knows the Next.js router's and the browser's prefetch headers", () => {
    expect(isPrefetch(new Headers({ "next-router-prefetch": "1" }))).toBe(true);
    expect(isPrefetch(new Headers({ purpose: "prefetch" }))).toBe(true);
    expect(isPrefetch(new Headers({ "sec-purpose": "prefetch;prerender" }))).toBe(true);
    expect(isPrefetch(new Headers({ rsc: "1" }))).toBe(false);
  });
});

describe("middleware", () => {
  it("moves the clock on for a signed-in admin's request", async () => {
    fake.user = { id: "admin-1" };
    const response = await middleware(request(`${SESSION}; tt-admin-last-active=${NOW - 10 * 60 * 1000}`));

    const cookie = setCookie(response, "tt-admin-last-active");
    expect(cookie).toMatch(new RegExp(`^tt-admin-last-active=${NOW};`));
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/Path=\/admin/i);
    expect(fake.signOut).not.toHaveBeenCalled();
    expect(pageHeader(response, "x-tt-idle-signed-out")).toBeNull();
  });

  it("starts the clock for a session that has no time yet", async () => {
    fake.user = { id: "admin-1" };
    const response = await middleware(request(SESSION));
    expect(setCookie(response, "tt-admin-last-active")).toMatch(new RegExp(`^tt-admin-last-active=${NOW};`));
    expect(fake.signOut).not.toHaveBeenCalled();
  });

  it("does not count a prefetch as activity", async () => {
    fake.user = { id: "admin-1" };
    const response = await middleware(
      request(`${SESSION}; tt-admin-last-active=${NOW - 10 * 60 * 1000}`, { "next-router-prefetch": "1" }),
    );
    expect(setCookie(response, "tt-admin-last-active")).toBeUndefined();
  });

  it("signs out a session idle for over an hour and sends a page load to the login page", async () => {
    fake.user = { id: "admin-1" };
    const response = await middleware(request(`${SESSION}; tt-admin-last-active=${NOW - IDLE_TIMEOUT_MS - 1000}`));

    expect(fake.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://www.terratechbharat.com/admin/login?error=idle");
    expect(setCookie(response, "sb-abc-auth-token")).toMatch(/Max-Age=0/i);
    expect(setCookie(response, "tt-admin-last-active")).toMatch(/Max-Age=0/i);
    expect(response.headers.get("cache-control")).toMatch(/no-store/);
  });

  it("lets an idle Server Action go on without the session, so requireAdmin() redirects it", async () => {
    fake.user = { id: "admin-1" };
    const response = await middleware(
      request(`${SESSION}; tt-admin-last-active=${NOW - IDLE_TIMEOUT_MS - 1000}`, { "next-action": "abc" }, "POST"),
    );

    expect(fake.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(response.headers.get("location")).toBeNull();
    // The page gets no session cookie, and is told why, so requireAdmin() can explain.
    expect(pageHeader(response, "cookie") ?? "").not.toMatch(/sb-abc-auth-token/);
    expect(pageHeader(response, "x-tt-idle-signed-out")).toBe("1");
    // The browser drops both cookies.
    expect(setCookie(response, "sb-abc-auth-token")).toMatch(/Max-Age=0/i);
    expect(setCookie(response, "tt-admin-last-active")).toMatch(/Max-Age=0/i);
    expect(response.headers.get("cache-control")).toMatch(/no-store/);
  });

  it("drops the session cookies even when Supabase cannot be reached to sign out", async () => {
    fake.user = { id: "admin-1" };
    fake.signOut = vi.fn(async () => {
      throw new Error("network down");
    });
    const response = await middleware(request(`${SESSION}; tt-admin-last-active=${NOW - 2 * IDLE_TIMEOUT_MS}`));
    expect(setCookie(response, "sb-abc-auth-token")).toMatch(/Max-Age=0/i);
    expect(response.headers.get("location")).toMatch(/error=idle$/);
  });

  it("leaves visitors without a session alone, and ignores a forged idle header", async () => {
    const response = await middleware(
      request(`tt-admin-last-active=${NOW - 2 * IDLE_TIMEOUT_MS}`, { "x-tt-idle-signed-out": "1" }),
    );
    expect(fake.signOut).not.toHaveBeenCalled();
    expect(setCookie(response, "tt-admin-last-active")).toBeUndefined();
    expect(pageHeader(response, "x-tt-idle-signed-out")).toBeNull();
  });
});
