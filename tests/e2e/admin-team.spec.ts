import { expect, test } from "@playwright/test";
import { E2E_ADMIN_EMAIL, E2E_PASSWORD } from "../../scripts/lib/e2e-users";
import { signInWithCookie } from "../support/admin-session";
import { expectNoHorizontalScroll, service, withTimeout } from "../support/admin-e2e";

// Admin > Team: the super admin adds a role and a team member limited to the UAE; the team member
// sees only their sections in the menu, only UAE buyers, and is turned away from other sections.

const RUN = Date.now().toString(36);
const memberEmail = `team-${RUN}@e2e.test`;
const roleName = `UAE sales ${RUN}`;

test.afterAll(async () => {
  await withTimeout(
    (async () => {
      const db = service();
      await db.from("wholesale_buyers").delete().like("company", `E2E team % ${RUN}`);
      const member = await db.from("admins").select("user_id").eq("email", memberEmail).maybeSingle();
      if (member.data) await db.auth.admin.deleteUser((member.data as { user_id: string }).user_id);
      await db.from("admin_roles").delete().eq("name", roleName);
    })(),
    15_000,
    "team cleanup",
  );
});

test("the super admin adds a role and a UAE team member, who sees only UAE buyers and their sections", async ({ page, browser }) => {
  const db = service();
  const buyers = await db
    .from("wholesale_buyers")
    .insert([
      { company: `E2E team India ${RUN}`, country: "IN" },
      { company: `E2E team UAE ${RUN}`, country: "AE" },
    ])
    .select("id");
  expect(buyers.error).toBeNull();

  await signInWithCookie(page.context(), E2E_ADMIN_EMAIL);

  // A role: Buyers can be edited, People only viewed.
  await page.goto("/admin/team/roles/new");
  await page.getByLabel("Role name").fill(roleName);
  await page.getByLabel("Buyers", { exact: true }).selectOption("2");
  await page.getByLabel("People", { exact: true }).selectOption("1");
  await page.getByRole("button", { name: "Add role" }).click();
  await expect(page.getByRole("heading", { level: 1, name: roleName })).toBeVisible();

  // A team member with that role, limited to the UAE.
  await page.goto("/admin/team/new");
  await page.getByLabel("Name").fill("Ravi");
  await page.getByLabel("Email").fill(memberEmail);
  await page.getByLabel("Password", { exact: true }).fill(E2E_PASSWORD);
  await page.getByLabel("Codes go to").fill(`Ravi-Codes-${RUN}@e2e.test`);
  await page.getByLabel("Role").selectOption({ label: roleName });
  await page.getByLabel("Only some countries").check();
  await page.getByLabel("UAE", { exact: true }).check();
  await page.getByRole("button", { name: "Add team member" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ravi" })).toBeVisible();
  await expect(page.getByText("Added. Give them the admin link")).toBeVisible();
  await expect(page.getByText(`Their codes go to ravi-codes-${RUN}@e2e.test.`)).toBeVisible();
  await expect(page.getByLabel("Codes go to")).toHaveValue(`ravi-codes-${RUN}@e2e.test`);

  await page.goto("/admin/team");
  const row = page.getByTestId("team-list").getByRole("listitem").filter({ hasText: memberEmail });
  await expect(row).toContainText(`${roleName} · UAE`);
  await expect(row).toContainText(`Codes go to ravi-codes-${RUN}@e2e.test`);
  await expectNoHorizontalScroll(page);

  // The team member, in a browser of their own.
  const context = await browser.newContext();
  const theirs = await context.newPage();
  await signInWithCookie(context, memberEmail);
  await theirs.goto("/admin");
  const nav = theirs.getByRole("navigation", { name: "Admin" });
  await expect(nav.getByRole("link", { name: "Buyers", exact: true })).toBeVisible();
  await expect(nav.getByRole("link", { name: "People", exact: true })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Products", exact: true })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Team members", exact: true })).toHaveCount(0);

  await theirs.goto(`/admin/buyers?q=${encodeURIComponent(`E2E team`)}`);
  await expect(theirs.getByRole("link", { name: `E2E team UAE ${RUN}` })).toBeVisible();
  await expect(theirs.getByRole("link", { name: `E2E team India ${RUN}` })).toHaveCount(0);

  // Other sections and the team pages send them back to the dashboard, which says why.
  for (const path of ["/admin/products", "/admin/team"]) {
    await theirs.goto(path);
    await expect(theirs).toHaveURL(/\/admin\?denied=1$/);
    await expect(theirs.getByRole("alert").filter({ hasText: "You do not have access" })).toBeVisible();
  }
  await context.close();
});

test("a team member's code email can be changed, cleared, and must be a real address", async ({ page }) => {
  const db = service();
  const email = `code-email-${RUN}@e2e.test`;
  const created = await db.auth.admin.createUser({ email, password: E2E_PASSWORD, email_confirm: true });
  expect(created.error).toBeNull();
  const id = created.data.user!.id;
  try {
    expect((await db.from("admins").insert({ user_id: id, email, name: "Code email", is_super: false })).error).toBeNull();
    await signInWithCookie(page.context(), E2E_ADMIN_EMAIL);
    await page.goto(`/admin/team/${id}`);

    await page.getByLabel("Codes go to").fill("not an email");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Enter a valid email address, or leave it blank")).toBeVisible();

    await page.getByLabel("Codes go to").fill(`own-${RUN}@e2e.test`);
    await page.getByRole("button", { name: "Save" }).click();
    await expect.poll(async () => (await db.from("admins").select("code_email").eq("user_id", id).single()).data?.code_email).toBe(`own-${RUN}@e2e.test`);

    await page.getByLabel("Codes go to").fill("");
    await page.getByRole("button", { name: "Save" }).click();
    await expect.poll(async () => (await db.from("admins").select("code_email").eq("user_id", id).single()).data?.code_email).toBe("");
  } finally {
    await db.auth.admin.deleteUser(id);
  }
});
