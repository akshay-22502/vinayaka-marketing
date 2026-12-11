import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { E2E_PASSWORD } from "../../scripts/lib/e2e-users";
import { envVar, signInWithCookie } from "../support/admin-session";
import { service, withTimeout } from "../support/admin-e2e";

// Admin > Change password: a team member changes their own password from the menu.

const RUN = Date.now().toString(36);
const email = `password-${RUN}@e2e.test`;
const NEW_PASSWORD = `new-password-${RUN}`;
let userId: string | undefined;

test.beforeAll(async () => {
  const db = service();
  const created = await db.auth.admin.createUser({ email, password: E2E_PASSWORD, email_confirm: true });
  expect(created.error).toBeNull();
  userId = created.data.user!.id;
  const admin = await db.from("admins").insert({ user_id: userId, email, name: "Priya", is_super: false, active: true });
  expect(admin.error).toBeNull();
});

test.afterAll(async () => {
  await withTimeout(
    (async () => {
      if (userId) await service().auth.admin.deleteUser(userId);
    })(),
    15_000,
    "password cleanup",
  );
});

async function passwordWorks(password: string): Promise<boolean> {
  const client = createClient(envVar("NEXT_PUBLIC_SUPABASE_URL"), envVar("NEXT_PUBLIC_SUPABASE_ANON_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (!error) await client.auth.signOut({ scope: "local" });
  return !error;
}

test("a team member changes their own password from the menu", async ({ page }) => {
  await signInWithCookie(page.context(), email);
  await page.goto("/admin");
  await page.getByRole("link", { name: "Change password" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Change password" })).toBeVisible();

  // Wrong current password.
  await page.getByLabel("Current password").fill("not-my-password");
  await page.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel("New password again").fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Your current password is not right")).toBeVisible();

  // The two new ones differ.
  await page.getByLabel("Current password").fill(E2E_PASSWORD);
  await page.getByLabel("New password again").fill(`${NEW_PASSWORD}x`);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("The two new passwords are not the same")).toBeVisible();

  // Right.
  await page.getByLabel("New password again").fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();

  expect(await passwordWorks(NEW_PASSWORD)).toBe(true);
  expect(await passwordWorks(E2E_PASSWORD)).toBe(false);

  // Still signed in here.
  await page.goto("/admin");
  await expect(page.getByRole("link", { name: "Change password" }).first()).toBeVisible();
});
