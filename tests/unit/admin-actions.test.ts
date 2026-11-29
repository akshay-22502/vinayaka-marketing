import { beforeEach, describe, expect, it, vi } from "vitest";

// The sign-in and sign-out Server Actions against a fake Supabase client. The happy path and the
// wrong-password path also run for real in tests/e2e/admin-auth.spec.ts; the branches that need
// Supabase to misbehave (rate limit, outage) can only be tested here.

vi.mock("next/navigation", () => ({
  // The real redirect() throws; so does this one, so code after it cannot run.
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));

const cookieJar = { set: vi.fn() };
vi.mock("next/headers", () => ({
  cookies: async () => cookieJar,
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }),
}));
vi.mock("@/lib/supabase/config", () => ({ supabaseCookieOptions: () => ({ secure: true }) }));

const getServerClient = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ getServerClient: () => getServerClient() }));

// The rate limits and the code store live in the database; the db tests cover them.
const hitRateLimits = vi.fn<(checks: unknown) => Promise<boolean>>(async () => true);
vi.mock("@/lib/admin/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/admin/rate-limit")>()),
  hitRateLimits: (checks: unknown) => hitRateLimits(checks),
}));
const sendLoginCode = vi.fn<(...args: unknown[]) => Promise<{ ok: true; maskedTo: string }>>(async () => ({ ok: true, maskedTo: "ak••••@example.com" }));
const checkLoginCode = vi.fn<(...args: unknown[]) => Promise<string>>(async () => "ok");
const forgetVerifiedSession = vi.fn<(sessionId: string | null) => Promise<undefined>>(async () => undefined);
vi.mock("@/lib/admin/login-code", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/admin/login-code")>()),
  sendLoginCode: (...args: unknown[]) => sendLoginCode(...args),
  checkLoginCode: (...args: unknown[]) => checkLoginCode(...args),
  forgetVerifiedSession: (sessionId: string | null) => forgetVerifiedSession(sessionId),
}));

const { resendLoginCode, signIn, signOut, verifyLoginCode } = await import("@/app/admin/actions");

const SESSION_ID = "6a1f9a52-1111-4a8b-9c1d-0123456789ab";
/** An access token (not signed: only its payload is read) carrying the session id. */
const ACCESS_TOKEN = `x.${Buffer.from(JSON.stringify({ sub: "user-1", session_id: SESSION_ID })).toString("base64url")}.y`;

type AuthFailure = { name: string; status?: number; message: string };

function fakeSupabase(options: {
  signInError?: AuthFailure;
  user?: { id: string; email?: string } | null;
  isAdmin?: boolean;
  /** Whether the account is in the admins table (defaults to isAdmin). */
  isAdminAccount?: boolean;
  rpcError?: { message: string };
}) {
  const { signInError, user = { id: "user-1", email: "owner@example.com" }, isAdmin = true, rpcError } = options;
  const isAdminAccount = options.isAdminAccount ?? isAdmin;
  const session = { access_token: ACCESS_TOKEN };
  const supabase = {
    auth: {
      signInWithPassword: vi.fn(async () =>
        signInError ? { data: { user: null, session: null }, error: signInError } : { data: { user, session }, error: null },
      ),
      getUser: vi.fn(async () => ({ data: { user }, error: null })),
      getSession: vi.fn(async () => ({ data: { session: user ? session : null }, error: null })),
      signOut: vi.fn(async () => ({ error: null })),
    },
    rpc: vi.fn(async (name: string) => ({
      data: rpcError ? null : name === "is_admin_account" ? isAdminAccount : isAdmin,
      error: rpcError ?? null,
    })),
  };
  getServerClient.mockResolvedValue(supabase);
  return supabase;
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

const WRONG = { error: "Incorrect email or password" };

beforeEach(() => {
  getServerClient.mockReset();
  cookieJar.set.mockReset();
  hitRateLimits.mockReset().mockResolvedValue(true);
  sendLoginCode.mockReset().mockResolvedValue({ ok: true, maskedTo: "ak••••@example.com" });
  checkLoginCode.mockReset().mockResolvedValue("ok");
  forgetVerifiedSession.mockReset();
});

describe("signIn", () => {
  it("goes to the dashboard when an admin signs in, trimming the email", async () => {
    const supabase = fakeSupabase({ isAdmin: true });

    await expect(signIn(null, form({ email: "  Owner@Example.com ", password: "secret-password" }))).rejects.toThrow(
      "REDIRECT /admin",
    );
    expect(supabase.auth.signInWithPassword).toHaveBeenCalledWith({
      email: "Owner@Example.com",
      password: "secret-password",
    });
    expect(supabase.auth.signOut).not.toHaveBeenCalled();
    // The idle clock starts now, so a time left from an earlier session cannot sign this one out.
    expect(cookieJar.set).toHaveBeenCalledWith(
      "tt-admin-last-active",
      expect.stringMatching(/^\d+$/),
      expect.objectContaining({ httpOnly: true, secure: true, path: "/admin" }),
    );
  });

  it("signs a user who is not an admin straight out and explains on the login page", async () => {
    const supabase = fakeSupabase({ isAdmin: false });

    await expect(signIn(null, form({ email: "user@example.com", password: "secret-password" }))).rejects.toThrow(
      "REDIRECT /admin/login?error=not-admin",
    );
    expect(supabase.auth.signOut).toHaveBeenCalledTimes(1);
  });

  it("shows the form with a generic error, and leaves no session, when the admin check fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const supabase = fakeSupabase({ rpcError: { message: "connection refused" } });

    await expect(signIn(null, form({ email: "owner@example.com", password: "secret-password" }))).resolves.toEqual({
      error: "We could not check your account just now. Please try signing in again.",
    });
    expect(supabase.auth.signOut).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it("gives one message for every credential problem, whatever Supabase says", async () => {
    for (const failure of [
      { name: "AuthApiError", status: 400, message: "Invalid login credentials" },
      { name: "AuthApiError", status: 400, message: "Email not confirmed" },
      { name: "AuthApiError", status: 400, message: "User not found" },
      { name: "AuthApiError", status: 403, message: "User is banned" },
    ]) {
      fakeSupabase({ signInError: failure });
      await expect(signIn(null, form({ email: "a@example.com", password: "x" }))).resolves.toEqual(WRONG);
    }
  });

  it("says so when Supabase rate-limits the attempts, or cannot be reached", async () => {
    fakeSupabase({ signInError: { name: "AuthApiError", status: 429, message: "over_request_rate_limit" } });
    await expect(signIn(null, form({ email: "a@example.com", password: "x" }))).resolves.toEqual({
      error: "Too many sign-in attempts. Please wait a few minutes and try again.",
    });

    fakeSupabase({ signInError: { name: "AuthRetryableFetchError", status: 0, message: "fetch failed" } });
    await expect(signIn(null, form({ email: "a@example.com", password: "x" }))).resolves.toEqual({
      error: "We could not reach the sign-in service. Please try again.",
    });
  });

  it("does not call Supabase when the email or password is missing", async () => {
    const supabase = fakeSupabase({});

    await expect(signIn(null, form({ email: "", password: "x" }))).resolves.toEqual(WRONG);
    await expect(signIn(null, form({ email: "a@example.com", password: "" }))).resolves.toEqual(WRONG);
    await expect(signIn(null, form({ email: "   ", password: "x" }))).resolves.toEqual(WRONG);
    await expect(signIn(null, form({ password: "x" }))).resolves.toEqual(WRONG);
    expect(supabase.auth.signInWithPassword).not.toHaveBeenCalled();
  });
});

describe("signIn with sign-in codes on", () => {
  it("emails a code and opens the code page when the password is right", async () => {
    const supabase = fakeSupabase({ isAdmin: false, isAdminAccount: true });

    await expect(signIn(null, form({ email: "owner@example.com", password: "secret-password" }))).rejects.toThrow(
      "REDIRECT /admin/login/verify?sent=1",
    );
    expect(sendLoginCode).toHaveBeenCalledWith("user-1", SESSION_ID, "owner@example.com");
    // The session stays: it is needed to type the code in.
    expect(supabase.auth.signOut).not.toHaveBeenCalled();
  });

  it("still opens the code page, with the reason, when the code cannot be emailed", async () => {
    fakeSupabase({ isAdmin: false, isAdminAccount: true });
    sendLoginCode.mockResolvedValue({ ok: false, error: "mail down" } as never);

    await expect(signIn(null, form({ email: "owner@example.com", password: "secret-password" }))).rejects.toThrow(
      "REDIRECT /admin/login/verify?error=send",
    );
  });

  it("refuses without asking Supabase once the attempts from this network or for this email are used up", async () => {
    const supabase = fakeSupabase({});
    hitRateLimits.mockResolvedValue(false);

    await expect(signIn(null, form({ email: "Owner@Example.com", password: "x" }))).resolves.toEqual({
      error: "Too many sign-in attempts. Please wait a few minutes and try again.",
    });
    expect(supabase.auth.signInWithPassword).not.toHaveBeenCalled();
    const keys = (hitRateLimits.mock.calls[0]?.[0] as [string, unknown][]).map(([key]) => key);
    expect(keys).toEqual([expect.stringMatching(/^login-ip:[0-9a-f]{64}$/), "login-email:owner@example.com"]);
  });
});

describe("verifyLoginCode", () => {
  it("opens the dashboard when the code is right, and starts the idle clock", async () => {
    fakeSupabase({ isAdmin: false, isAdminAccount: true });

    await expect(verifyLoginCode(null, form({ code: "123 456" }))).rejects.toThrow("REDIRECT /admin");
    expect(checkLoginCode).toHaveBeenCalledWith("user-1", SESSION_ID, "123456");
    expect(cookieJar.set).toHaveBeenCalledWith("tt-admin-last-active", expect.any(String), expect.anything());
  });

  it("explains a wrong, used-up or expired code", async () => {
    fakeSupabase({ isAdmin: false, isAdminAccount: true });
    checkLoginCode.mockResolvedValue("wrong");
    await expect(verifyLoginCode(null, form({ code: "123456" }))).resolves.toEqual({ error: expect.stringMatching(/not right/) });
    checkLoginCode.mockResolvedValue("too_many");
    await expect(verifyLoginCode(null, form({ code: "123456" }))).resolves.toEqual({ error: expect.stringMatching(/Too many wrong codes/) });
    checkLoginCode.mockResolvedValue("expired");
    await expect(verifyLoginCode(null, form({ code: "123456" }))).resolves.toEqual({ error: expect.stringMatching(/expired/) });
  });

  it("does not check a code that is not 6 digits, or once the tries are used up", async () => {
    fakeSupabase({ isAdmin: false, isAdminAccount: true });
    await expect(verifyLoginCode(null, form({ code: "12345" }))).resolves.toEqual({ error: "Type the 6-digit code from the email." });
    hitRateLimits.mockResolvedValue(false);
    await expect(verifyLoginCode(null, form({ code: "123456" }))).resolves.toEqual({ error: expect.stringMatching(/Too many tries/) });
    expect(checkLoginCode).not.toHaveBeenCalled();
  });

  it("sends away anyone who is not waiting for a code", async () => {
    fakeSupabase({ user: null });
    await expect(verifyLoginCode(null, form({ code: "123456" }))).rejects.toThrow("REDIRECT /admin/login");

    fakeSupabase({ isAdmin: true });
    await expect(verifyLoginCode(null, form({ code: "123456" }))).rejects.toThrow("REDIRECT /admin");

    const supabase = fakeSupabase({ isAdmin: false, isAdminAccount: false });
    await expect(verifyLoginCode(null, form({ code: "123456" }))).rejects.toThrow("REDIRECT /admin/login?error=not-admin");
    expect(supabase.auth.signOut).toHaveBeenCalledTimes(1);
    expect(checkLoginCode).not.toHaveBeenCalled();
  });
});

describe("resendLoginCode", () => {
  it("emails a new code and says where", async () => {
    fakeSupabase({ isAdmin: false, isAdminAccount: true });
    await expect(resendLoginCode()).resolves.toEqual({ notice: "A new code was emailed to ak••••@example.com." });
    expect(sendLoginCode).toHaveBeenCalledWith("user-1", SESSION_ID, "owner@example.com");
  });

  it("stops after too many codes", async () => {
    fakeSupabase({ isAdmin: false, isAdminAccount: true });
    hitRateLimits.mockResolvedValue(false);
    await expect(resendLoginCode()).resolves.toEqual({ error: expect.stringMatching(/Too many tries/) });
    expect(sendLoginCode).not.toHaveBeenCalled();
  });
});

describe("signOut", () => {
  it("ends the session, forgets that it typed its code, and returns to the login page", async () => {
    const supabase = fakeSupabase({});

    await expect(signOut()).rejects.toThrow("REDIRECT /admin/login");
    expect(supabase.auth.signOut).toHaveBeenCalledTimes(1);
    expect(forgetVerifiedSession).toHaveBeenCalledWith(SESSION_ID);
  });
});
