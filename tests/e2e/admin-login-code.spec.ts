import { createHash } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { E2E_ADMIN_EMAIL, E2E_PASSWORD } from "../../scripts/lib/e2e-users";
import { BASE_URL, envVar, readSession, signInWithCookie, type SessionCookie } from "../support/admin-session";

// The emailed sign-in code, with codes switched on (they are off in the other specs). The e2e
// server has no mailbox, so it only logs the email; the test stores a code it knows for the
// session instead, the same way the server does.

function service(): SupabaseClient {
  return createClient(envVar("NEXT_PUBLIC_SUPABASE_URL"), envVar("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function setCodes(required: boolean): Promise<void> {
  const { error } = await service()
    .from("admin_security")
    .update({ login_code_required: required, login_code_email: required ? "codes@e2e.test" : "" })
    .eq("id", true);
  if (error) throw new Error(error.message);
}

function sessionIdOf(accessToken: string): string {
  const payload = JSON.parse(Buffer.from(accessToken.split(".")[1]!, "base64url").toString("utf8")) as { session_id: string };
  return payload.session_id;
}

/** Replaces the session's emailed code with one the test knows. */
async function knownCode(page: Page, code: string): Promise<void> {
  const session = await readSession((await page.context().cookies()) as SessionCookie[]);
  const sessionId = sessionIdOf(session.access_token);
  const { data } = await service().auth.getUser(session.access_token);
  const { error } = await service().rpc("create_admin_login_code", {
    p_user_id: data.user!.id,
    p_session_id: sessionId,
    p_code_hash: createHash("sha256").update(`${sessionId}:${code}`).digest("hex"),
    p_ttl_seconds: 600,
  });
  if (error) throw new Error(error.message);
}

const alert = (page: Page) => page.locator('main [role="alert"]');

test.beforeAll(async () => {
  await setCodes(true);
});
test.beforeEach(async () => {
  // The other specs sign in through the form too; start this one with fresh counts.
  await service().from("rate_limits").delete().neq("key", "");
});
test.afterAll(async () => {
  await setCodes(false);
});

test("after the password, the admin types the emailed code and only then gets in", async ({ page }) => {
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(E2E_ADMIN_EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page).toHaveURL(`${BASE_URL}/admin/login/verify?sent=1`);
  await expect(page.getByRole("heading", { level: 1, name: "Enter your sign-in code" })).toBeVisible();
  await expect(page.getByText("We emailed a 6-digit code to the inbox set for your codes.")).toBeVisible();

  // The admin pages stay closed until the code is typed.
  await page.goto("/admin/buyers");
  await expect(page).toHaveURL(`${BASE_URL}/admin/login/verify`);
  await page.goto("/admin/login");
  await expect(page).toHaveURL(`${BASE_URL}/admin/login/verify`);

  await page.getByLabel("Code").fill("000000");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(alert(page)).toContainText("That code is not right");

  await page.getByRole("button", { name: "Email me a new code" }).click();
  await expect(page.getByRole("status").filter({ hasText: "A new code was emailed to co•••@e2e.test." })).toBeVisible();

  await knownCode(page, "424242");
  await page.getByLabel("Code").fill("424 242");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(`${BASE_URL}/admin`);
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
});

test("a session with only the password cannot read admin data through the database API either", async ({ context }) => {
  const session = await readSession(await signInWithCookie(context, E2E_ADMIN_EMAIL));
  const api = createClient(envVar("NEXT_PUBLIC_SUPABASE_URL"), envVar("NEXT_PUBLIC_SUPABASE_ANON_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${session.access_token}` } },
  });
  expect((await api.rpc("is_admin")).data).toBe(false);
  expect((await api.from("quote_requests").select("id")).data ?? []).toEqual([]);
  expect((await api.from("admin_security").select("*")).data ?? []).toEqual([]);
});

test("the code page can be left with Cancel and sign out", async ({ page, context }) => {
  await signInWithCookie(context, E2E_ADMIN_EMAIL);
  await page.goto("/admin");
  await expect(page).toHaveURL(`${BASE_URL}/admin/login/verify`);
  await page.getByRole("button", { name: "Cancel and sign out" }).click();
  await expect(page).toHaveURL(`${BASE_URL}/admin/login`);
  await page.goto("/admin");
  await expect(page).toHaveURL(`${BASE_URL}/admin/login`);
});

test("too many passwords from one place are refused before Supabase is asked", async ({ page }) => {
  await page.goto("/admin/login");
  for (let attempt = 1; attempt <= 10; attempt += 1) {
    await page.getByLabel("Email").fill(`nobody-${attempt}@e2e.test`);
    await page.getByLabel("Password", { exact: true }).fill("wrong");
    await Promise.all([
      page.waitForResponse((response) => response.request().method() === "POST" && response.url().includes("/admin/login")),
      page.getByRole("button", { name: "Sign in" }).click(),
    ]);
    await expect(page.locator('form [role="alert"]')).toHaveText("Incorrect email or password");
  }
  await page.getByLabel("Email").fill(E2E_ADMIN_EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator('form [role="alert"]')).toHaveText("Too many sign-in attempts. Please wait a few minutes and try again.");
  await service().from("rate_limits").delete().neq("key", "");
});

/** Replaces the session's emailed list or export code with one the test knows. */
async function knownDataCode(page: Page, purpose: "lists" | "export", code: string): Promise<void> {
  const session = await readSession((await page.context().cookies()) as SessionCookie[]);
  const sessionId = sessionIdOf(session.access_token);
  const { data } = await service().auth.getUser(session.access_token);
  const { error } = await service().rpc("create_admin_data_code", {
    p_user_id: data.user!.id,
    p_session_id: sessionId,
    p_purpose: purpose,
    p_code_hash: createHash("sha256").update(`${purpose}:${sessionId}:${code}`).digest("hex"),
    p_ttl_seconds: 600,
  });
  if (error) throw new Error(error.message);
}

/** A team member (not a super admin) who may view Buyers and Suppliers and download them. */
async function teamMemberWithDownloads(codeEmail = ""): Promise<{ email: string; remove: () => Promise<void> }> {
  const email = `codes-member-${Date.now()}@e2e.test`;
  const created = await service().auth.admin.createUser({ email, password: E2E_PASSWORD, email_confirm: true });
  if (created.error) throw new Error(created.error.message);
  const id = created.data.user!.id;
  const row = await service().from("admins").insert({ user_id: id, email, name: "Code tester", is_super: false, countries: null, code_email: codeEmail });
  if (row.error) throw new Error(row.error.message);
  const levels = await service()
    .from("admin_user_sections")
    .insert(["buyers", "suppliers", "exports"].map((section) => ({ user_id: id, section, level: 1 })));
  if (levels.error) throw new Error(levels.error.message);
  return { email, remove: async () => void (await service().auth.admin.deleteUser(id)) };
}

test("a super admin opens the lists and downloads with only the sign-in code", async ({ page }) => {
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(E2E_ADMIN_EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(`${BASE_URL}/admin/login/verify?sent=1`);
  await knownCode(page, "424242");
  await page.getByLabel("Code").fill("424242");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(`${BASE_URL}/admin`);

  for (const path of ["/admin/buyers", "/admin/suppliers", "/admin/buyers/export?format=xlsx", "/admin/suppliers/export?format=pdf"]) {
    expect((await page.request.get(path, { maxRedirects: 0 })).status(), path).toBe(200);
  }
});

test("for team members, the suppliers list and the downloads need a fresh emailed code; the buyers list does not", async ({ page }) => {
  const member = await teamMemberWithDownloads();
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(member.email);
  await page.getByLabel("Password", { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(`${BASE_URL}/admin/login/verify?sent=1`);
  await knownCode(page, "515151");
  await page.getByLabel("Code").fill("515151");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(`${BASE_URL}/admin`);

  // The server refuses the lists and the files themselves, not only the buttons.
  for (const path of ["/admin/suppliers"]) {
    const refused = await page.request.get(path, { maxRedirects: 0 });
    expect(refused.status()).toBeGreaterThanOrEqual(300);
    expect(refused.status()).toBeLessThan(400);
    expect(refused.headers()["location"]).toContain(`/admin/data-code?next=${encodeURIComponent(path)}`);
  }
  const refusedFile = await page.request.get("/admin/buyers/export?format=xlsx", { maxRedirects: 0 });
  expect(refusedFile.status()).toBe(303);
  expect(refusedFile.headers()["location"]).toBe("/admin/data-code?next=%2Fadmin%2Fbuyers%2Fexport%3Fformat%3Dxlsx");

  // The buyers list opens without a code.
  const company = `Export code test ${Date.now()}`;
  const inserted = await service().from("wholesale_buyers").insert({ company, country: "IN" });
  if (inserted.error) throw new Error(inserted.error.message);
  await page.goto(`/admin/buyers?q=${encodeURIComponent(company)}`);
  await expect(page.getByText("Download 1 buyer:")).toBeVisible();

  // Opening the suppliers list asks for a list code.
  await page.goto("/admin/suppliers");
  await expect(page).toHaveURL(/\/admin\/data-code\?next=/);
  await expect(page.getByRole("heading", { level: 1, name: "Enter the list code" })).toBeVisible();
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("status").filter({ hasText: "We emailed a 6-digit code to co•••@e2e.test." })).toBeVisible();
  await page.getByLabel("Code").fill("000000");
  await page.getByRole("button", { name: "Check code and open" }).click();
  await expect(page.locator('main [role="alert"]')).toContainText("That code is not right");
  await knownDataCode(page, "lists", "717171");
  await page.getByLabel("Code").fill("717171");
  await page.getByRole("button", { name: "Check code and open" }).click();
  await expect(page).toHaveURL(`${BASE_URL}/admin/suppliers`);

  // A buyers download still needs its own code.
  await page.goto(`/admin/buyers?q=${encodeURIComponent(company)}`);
  await page.getByRole("link", { name: "Excel", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/data-code\?next=/);
  await expect(page.getByText("To download the buyers list as Excel")).toBeVisible();
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByLabel("Code")).toBeVisible();
  await knownDataCode(page, "export", "626262");
  await page.getByLabel("Code").fill("626262");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Check code and download" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^terratech-buyers-\d{4}-\d{2}-\d{2}\.xlsx$/);

  // Unlocked for this session for a few minutes: other downloads go straight through.
  const pdf = await page.request.get("/admin/suppliers/export?format=pdf", { maxRedirects: 0 });
  expect(pdf.status()).toBe(200);
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");

  // The code page cannot be used to send the admin anywhere else.
  await page.goto("/admin/data-code?next=https%3A%2F%2Fevil.example%2F");
  await expect(page.getByText("This link is not valid.")).toBeVisible();
  await member.remove();
});

test("a team member with their own code email gets their sign-in and download codes there", async ({ page }) => {
  const member = await teamMemberWithDownloads("ownbox@e2e.test");
  try {
    await page.goto("/admin/login");
    await page.getByLabel("Email").fill(member.email);
    await page.getByLabel("Password", { exact: true }).fill(E2E_PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(`${BASE_URL}/admin/login/verify?sent=1`);
    await page.getByRole("button", { name: "Email me a new code" }).click();
    await expect(page.getByRole("status").filter({ hasText: "A new code was emailed to ow••••@e2e.test." })).toBeVisible();

    await knownCode(page, "616161");
    await page.getByLabel("Code").fill("616161");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(`${BASE_URL}/admin`);

    await page.goto(`/admin/data-code?next=${encodeURIComponent("/admin/buyers/export?format=xlsx")}`);
    await page.getByRole("button", { name: "Email me a code", exact: true }).click();
    await expect(page.getByText("We emailed a 6-digit code to ow••••@e2e.test.")).toBeVisible();
  } finally {
    await member.remove();
  }
});
