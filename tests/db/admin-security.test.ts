import { createHash, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anonClient, createUser, serviceClient, signedInClient } from "./helpers";

// The database half of the admin security work (migration 20261201000001): the emailed sign-in
// code that is_admin() now needs, the one-email-a-day claims, and the rate limit counter.

const run = randomUUID().slice(0, 8);
const password = "Test-password-123";
const adminEmail = `otp-admin-${run}@example.test`;
const service = serviceClient();
let adminId: string;
const buyerIds: string[] = [];

const hash = (sessionId: string, code: string) => createHash("sha256").update(`${sessionId}:${code}`).digest("hex");

async function sessionIdOf(client: SupabaseClient): Promise<string> {
  const { data } = await client.auth.getSession();
  const payload = data.session!.access_token.split(".")[1]!;
  return (JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { session_id: string }).session_id;
}

async function setCodesRequired(required: boolean): Promise<void> {
  const { error } = await service
    .from("admin_security")
    .update({ login_code_required: required, login_code_email: required ? "codes@example.test" : "" })
    .eq("id", true);
  if (error) throw new Error(error.message);
}

async function isAdmin(client: SupabaseClient): Promise<boolean> {
  const { data, error } = await client.rpc("is_admin");
  if (error) throw new Error(error.message);
  return data === true;
}

beforeAll(async () => {
  adminId = await createUser(adminEmail, password, { admin: true });
  for (const label of ["a", "b", "c"]) {
    const { data, error } = await service
      .from("wholesale_buyers")
      .insert({ company: `OTP test ${label} ${run}`, country: "IN", email: `buyer-${label}-${run}@example.test` })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    buyerIds.push(data.id as string);
  }
});

afterAll(async () => {
  await setCodesRequired(false);
  await service.from("buyer_email_log").delete().in("buyer_id", buyerIds);
  await service.from("wholesale_buyers").delete().in("id", buyerIds);
  await service.from("rate_limits").delete().like("key", `test-${run}%`);
});

describe("sign-in codes", () => {
  it("leave is_admin() as it was while they are off", async () => {
    await setCodesRequired(false);
    const admin = await signedInClient(adminEmail, password);
    expect(await isAdmin(admin)).toBe(true);
  });

  it("when on, keep a password-only session out of every admin table until the code is typed", async () => {
    await setCodesRequired(true);
    const admin = await signedInClient(adminEmail, password);
    const sessionId = await sessionIdOf(admin);

    expect(await isAdmin(admin)).toBe(false);
    expect((await admin.rpc("is_admin_account")).data).toBe(true);
    const hidden = await admin.from("wholesale_buyers").select("id").in("id", buyerIds);
    expect(hidden.data ?? []).toHaveLength(0);

    const stored = await service.rpc("create_admin_login_code", {
      p_user_id: adminId,
      p_session_id: sessionId,
      p_code_hash: hash(sessionId, "123456"),
      p_ttl_seconds: 600,
    });
    expect(stored.error).toBeNull();

    const verify = (code: string, session = sessionId) =>
      service.rpc("verify_admin_login_code", {
        p_user_id: adminId,
        p_session_id: session,
        p_code_hash: hash(session, code),
        p_session_hours: 12,
      });
    expect((await verify("000000")).data).toBe("wrong");
    // A code is bound to its session: the right digits for another session do nothing.
    expect((await verify("123456", randomUUID())).data).toBe("expired");
    expect((await verify("123456")).data).toBe("ok");
    expect(await isAdmin(admin)).toBe(true);
    const visible = await admin.from("wholesale_buyers").select("id").in("id", buyerIds);
    expect(visible.data).toHaveLength(3);

    // A used code cannot be used again.
    expect((await verify("123456")).data).toBe("expired");

    // Another session of the same account (someone else with the password) is still out.
    const other = await signedInClient(adminEmail, password);
    expect(await isAdmin(other)).toBe(false);

    // Signing out ends it at once, even though the old access token has not expired yet.
    const oldToken = (await admin.auth.getSession()).data.session!.access_token;
    await admin.auth.signOut({ scope: "local" });
    const withOldToken = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${oldToken}` } },
    });
    expect(await isAdmin(withOldToken)).toBe(false);
  });

  it("allow 5 wrong tries per code, then only a new code works", async () => {
    await setCodesRequired(true);
    const admin = await signedInClient(adminEmail, password);
    const sessionId = await sessionIdOf(admin);
    const create = (code: string) =>
      service.rpc("create_admin_login_code", { p_user_id: adminId, p_session_id: sessionId, p_code_hash: hash(sessionId, code), p_ttl_seconds: 600 });
    const verify = async (code: string) =>
      (await service.rpc("verify_admin_login_code", { p_user_id: adminId, p_session_id: sessionId, p_code_hash: hash(sessionId, code), p_session_hours: 12 })).data;

    await create("111111");
    for (let attempt = 1; attempt <= 4; attempt += 1) expect(await verify("999999")).toBe("wrong");
    expect(await verify("999999")).toBe("too_many");
    expect(await verify("111111")).toBe("too_many");

    await create("222222");
    expect(await verify("111111")).toBe("wrong");
    expect(await verify("222222")).toBe("ok");
  });

  it("expire", async () => {
    await setCodesRequired(true);
    const admin = await signedInClient(adminEmail, password);
    const sessionId = await sessionIdOf(admin);
    await service.rpc("create_admin_login_code", { p_user_id: adminId, p_session_id: sessionId, p_code_hash: hash(sessionId, "333333"), p_ttl_seconds: 0 });
    const outcome = await service.rpc("verify_admin_login_code", { p_user_id: adminId, p_session_id: sessionId, p_code_hash: hash(sessionId, "333333"), p_session_hours: 12 });
    expect(outcome.data).toBe("expired");
  });

  it("cannot be read, made or checked by a signed-in user or a visitor", async () => {
    await setCodesRequired(true);
    const admin = await signedInClient(adminEmail, password);
    const sessionId = await sessionIdOf(admin);
    for (const client of [admin, anonClient()]) {
      expect((await client.from("admin_security").select("*")).data ?? []).toHaveLength(0);
      expect((await client.from("admin_verified_sessions").insert({ session_id: sessionId, user_id: adminId, expires_at: "2100-01-01" })).error).not.toBeNull();
      expect((await client.rpc("verify_admin_login_code", { p_user_id: adminId, p_session_id: sessionId, p_code_hash: "x", p_session_hours: 1 })).error).not.toBeNull();
      expect((await client.rpc("create_admin_login_code", { p_user_id: adminId, p_session_id: sessionId, p_code_hash: "x", p_ttl_seconds: 600 })).error).not.toBeNull();
      expect((await client.rpc("claim_buyer_emails", { p_items: [], p_what: "" })).error).not.toBeNull();
      expect((await client.rpc("rate_limit_hit", { p_key: "x", p_max: 1, p_window_seconds: 1 })).error).not.toBeNull();
    }
    expect(await isAdmin(admin)).toBe(false);
  });

  it("cannot be required without an address to send them to", async () => {
    const { error } = await service.from("admin_security").update({ login_code_required: true, login_code_email: "" }).eq("id", true);
    expect(error).not.toBeNull();
  });
});

describe("data codes (lists and exports)", () => {
  type Purpose = "lists" | "export";
  const dataHash = (purpose: Purpose, sessionId: string, code: string) => createHash("sha256").update(`${purpose}:${sessionId}:${code}`).digest("hex");
  const unlocked = async (sessionId: string, purpose: Purpose = "export", extend = 0) =>
    (await service.rpc("admin_data_unlocked", { p_user_id: adminId, p_session_id: sessionId, p_purpose: purpose, p_extend_minutes: extend })).data;
  const create = (sessionId: string, purpose: Purpose, code: string, ttl = 600) =>
    service.rpc("create_admin_data_code", { p_user_id: adminId, p_session_id: sessionId, p_purpose: purpose, p_code_hash: dataHash(purpose, sessionId, code), p_ttl_seconds: ttl });
  const verify = async (sessionId: string, purpose: Purpose, code: string, minutes = 10, hashPurpose: Purpose = purpose) =>
    (await service.rpc("verify_admin_data_code", { p_user_id: adminId, p_session_id: sessionId, p_purpose: purpose, p_code_hash: dataHash(hashPurpose, sessionId, code), p_unlock_minutes: minutes })).data;

  it("are not needed while sign-in codes are off", async () => {
    await setCodesRequired(false);
    expect(await unlocked(randomUUID(), "lists")).toBe(true);
    expect(await unlocked(randomUUID(), "export")).toBe(true);
  });

  it("unlock one purpose for the one session that typed the right code, and only once per code", async () => {
    await setCodesRequired(true);
    const sessionId = randomUUID();
    expect(await unlocked(sessionId)).toBe(false);

    expect((await create(sessionId, "export", "123456")).error).toBeNull();
    expect(await verify(sessionId, "export", "000000")).toBe("wrong");
    expect(await verify(randomUUID(), "export", "123456")).toBe("expired");
    // A sign-in code hash, or a list code hash, for the same digits does not count.
    const loginHash = await service.rpc("verify_admin_data_code", { p_user_id: adminId, p_session_id: sessionId, p_purpose: "export", p_code_hash: hash(sessionId, "123456"), p_unlock_minutes: 10 });
    expect(loginHash.data).toBe("wrong");
    expect(await verify(sessionId, "export", "123456", 10, "lists")).toBe("wrong");
    // An export code does not open the lists.
    expect(await verify(sessionId, "lists", "123456")).toBe("expired");
    expect(await verify(sessionId, "export", "123456")).toBe("ok");
    expect(await unlocked(sessionId, "export")).toBe(true);
    expect(await unlocked(sessionId, "lists")).toBe(false);
    expect(await unlocked(randomUUID(), "export")).toBe(false);
    expect(await verify(sessionId, "export", "123456")).toBe("expired");

    // 5 wrong tries end a code.
    await create(sessionId, "lists", "222222");
    for (let attempt = 1; attempt <= 4; attempt += 1) expect(await verify(sessionId, "lists", "999999")).toBe("wrong");
    expect(await verify(sessionId, "lists", "999999")).toBe("too_many");
    expect(await verify(sessionId, "lists", "222222")).toBe("too_many");

    // Codes expire.
    await create(sessionId, "lists", "333333", 0);
    expect(await verify(sessionId, "lists", "333333")).toBe("expired");
  });

  it("stop working when the unlock time is over, and a list view moves a live unlock on", async () => {
    await setCodesRequired(true);
    const ended = randomUUID();
    await create(ended, "lists", "444444");
    await verify(ended, "lists", "444444", 0);
    expect(await unlocked(ended, "lists", 30)).toBe(false);

    const live = randomUUID();
    await create(live, "lists", "555555");
    await verify(live, "lists", "555555", 1);
    expect(await unlocked(live, "lists", 30)).toBe(true);
    const { data } = await service.from("admin_data_unlocks").select("expires_at").eq("session_id", live).eq("purpose", "lists").single();
    expect(new Date(data!.expires_at as string).getTime() - Date.now()).toBeGreaterThan(29 * 60 * 1000);
  });

  it("cannot be read, made, checked or skipped by a signed-in user or a visitor", async () => {
    await setCodesRequired(true);
    const admin = await signedInClient(adminEmail, password);
    const sessionId = await sessionIdOf(admin);
    for (const client of [admin, anonClient()]) {
      expect((await client.from("admin_data_codes").select("*")).data ?? []).toHaveLength(0);
      expect((await client.from("admin_data_unlocks").insert({ session_id: sessionId, purpose: "lists", user_id: adminId, expires_at: "2100-01-01" })).error).not.toBeNull();
      expect((await client.rpc("create_admin_data_code", { p_user_id: adminId, p_session_id: sessionId, p_purpose: "lists", p_code_hash: "x", p_ttl_seconds: 600 })).error).not.toBeNull();
      expect((await client.rpc("verify_admin_data_code", { p_user_id: adminId, p_session_id: sessionId, p_purpose: "lists", p_code_hash: "x", p_unlock_minutes: 10 })).error).not.toBeNull();
      expect((await client.rpc("admin_data_unlocked", { p_user_id: adminId, p_session_id: sessionId, p_purpose: "lists", p_extend_minutes: 0 })).error).not.toBeNull();
    }
    expect(await unlocked(sessionId, "lists")).toBe(false);
  });
});

describe("one email a day per buyer", () => {
  const claim = async (items: { buyer_id: string; email: string }[]) => {
    const { data, error } = await service.rpc("claim_buyer_emails", { p_items: items, p_what: `test ${run}` });
    if (error) throw new Error(error.message);
    return (data ?? []) as { buyer_id: string; claim_id: string }[];
  };

  it("claims each buyer once in 24 hours, by buyer and by address", async () => {
    const [a, b, c] = buyerIds as [string, string, string];
    const first = await claim([
      { buyer_id: a, email: `buyer-a-${run}@example.test` },
      // Same inbox as buyer a: skipped.
      { buyer_id: b, email: `BUYER-A-${run}@example.test` },
    ]);
    expect(first.map((row) => row.buyer_id)).toEqual([a]);

    // Sent: a stays blocked. A second send in the same day reaches only c.
    await service.rpc("finish_buyer_emails", { p_sent: [first[0]!.claim_id], p_failed: [] });
    const second = await claim([
      { buyer_id: a, email: `other-${run}@example.test` },
      { buyer_id: c, email: `buyer-c-${run}@example.test` },
    ]);
    expect(second.map((row) => row.buyer_id)).toEqual([c]);

    // A failed email frees its claim, so the buyer can be tried again.
    await service.rpc("finish_buyer_emails", { p_sent: [], p_failed: [second[0]!.claim_id] });
    expect((await claim([{ buyer_id: c, email: `buyer-c-${run}@example.test` }])).map((row) => row.buyer_id)).toEqual([c]);
  });

  it("can be read by an admin but not changed", async () => {
    await setCodesRequired(false);
    const admin = await signedInClient(adminEmail, password);
    const rows = await admin.from("buyer_email_log").select("id").in("buyer_id", buyerIds);
    expect(rows.data?.length).toBeGreaterThan(0);
    await admin.from("buyer_email_log").delete().in("buyer_id", buyerIds);
    const still = await service.from("buyer_email_log").select("id").in("buyer_id", buyerIds);
    expect(still.data?.length).toBe(rows.data?.length);
  });
});

describe("rate_limit_hit", () => {
  it("allows the first hits in a window and refuses the rest", async () => {
    const key = `test-${run}-limit`;
    const hit = async () => (await service.rpc("rate_limit_hit", { p_key: key, p_max: 2, p_window_seconds: 60 })).data;
    expect([await hit(), await hit(), await hit()]).toEqual([true, true, false]);
  });

  it("starts again after the window", async () => {
    const key = `test-${run}-window`;
    const hit = async () => (await service.rpc("rate_limit_hit", { p_key: key, p_max: 1, p_window_seconds: 1 })).data;
    expect(await hit()).toBe(true);
    expect(await hit()).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 1_100));
    expect(await hit()).toBe(true);
  });
});
