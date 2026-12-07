import { createHash } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { E2E_ADMIN_EMAIL } from "../../scripts/lib/e2e-users";
import { signInWithCookie } from "../support/admin-session";
import { expectNoHorizontalScroll, service, withTimeout } from "../support/admin-e2e";

// The portal's Company and Team pages: an Owner keeps the company details and delivery locations up
// to date and adds a colleague; a Viewer sees the same but cannot change anything; the admin sees the
// changes on the buyer's page and in a new quotation. Members are made with the service role.

const RUN = Date.now().toString(36);
const company = `E2E portal company ${RUN}`;
const ownerEmail = `owner-${RUN}@example.test`;
const viewerEmail = `viewer-${RUN}@example.test`;
let buyerId: string;

async function member(email: string, role: string): Promise<void> {
  const { error } = await service().from("portal_members").insert({ buyer_id: buyerId, email, role });
  if (error) throw new Error(error.message);
}

async function portalPage(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/portal/login");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in code" }).click();
  await expect(page.getByLabel("Code")).toBeVisible();
  const { error } = await service().rpc("create_portal_login_code", {
    p_email: email,
    p_code_hash: createHash("sha256").update(`portal:${email}:424242`).digest("hex"),
    p_ttl_seconds: 600,
  });
  if (error) throw new Error(error.message);
  await page.getByLabel("Code").fill("424242");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Welcome" })).toBeVisible();
  return page;
}

test.beforeAll(async () => {
  await service().from("rate_limits").delete().neq("key", "");
  const created = await service().from("wholesale_buyers").insert({ company, country: "KE" }).select("id").single();
  if (created.error) throw new Error(created.error.message);
  buyerId = (created.data as { id: string }).id;
  // Users are made the way an invite makes them.
  for (const email of [ownerEmail, viewerEmail]) {
    const made = await service().auth.admin.createUser({ email, email_confirm: true });
    if (made.error) throw new Error(made.error.message);
  }
  await member(ownerEmail, "owner");
  await member(viewerEmail, "viewer");
  const ids = await service().from("portal_members").select("id, email").eq("buyer_id", buyerId);
  for (const row of (ids.data ?? []) as { id: string; email: string }[]) {
    const user = await service().rpc("portal_auth_user_id", { p_email: row.email });
    await service().from("portal_members").update({ user_id: user.data }).eq("id", row.id);
  }
});

test.afterAll(async () => {
  await withTimeout(
    (async () => {
      await service().from("wholesale_buyers").delete().eq("id", buyerId);
    })(),
    10_000,
    "cleanup",
  );
});

test("an Owner keeps the company and delivery locations up to date, and adds a colleague", async ({ browser }) => {
  const page = await portalPage(browser, ownerEmail);
  await page.getByRole("navigation", { name: "Portal" }).getByRole("link", { name: "Company" }).click();
  await expect(page.getByRole("heading", { level: 1, name: company })).toBeVisible();

  // A port, which becomes the default as the first location.
  await page.getByRole("link", { name: "Add a location" }).click();
  await page.getByLabel("Port", { exact: true }).selectOption({ label: "Mombasa, Kenya" });
  await page.getByLabel("Contact at delivery").fill("Clearing agent Wanjiru");
  await page.getByRole("button", { name: "Add location" }).click();
  await expect(page.getByText("Delivery location saved.")).toBeVisible();
  const list = page.getByRole("region", { name: "Delivery locations" });
  await expect(list.getByRole("listitem").filter({ hasText: "Mombasa, Kenya (port)" }).getByText("Default")).toBeVisible();

  // A site; a missing address is refused.
  await page.getByRole("link", { name: "Add a location" }).click();
  await page.getByLabel("A site or warehouse address").check();
  await page.getByLabel("Site name").fill("Thika road site");
  await page.getByRole("button", { name: "Add location" }).click();
  await expect(page.getByText("Enter the site address")).toBeVisible();
  await page.getByLabel("Address", { exact: true }).fill("Km 12, Thika Road");
  await page.getByLabel("City", { exact: true }).fill("Nairobi");
  await page.getByRole("button", { name: "Add location" }).click();
  await expect(list.getByRole("listitem").filter({ hasText: "Thika road site, Nairobi" })).toBeVisible();

  // Company details.
  await page.getByLabel("Registered name").fill("E2E Portal Company Limited");
  await page.getByLabel("Tax / VAT number").fill("P051234567X");
  await page.getByRole("button", { name: "Save company details" }).click();
  await expect(page.locator('form [role="status"]')).toContainText("Saved");
  await page.setViewportSize({ width: 375, height: 800 });
  await expectNoHorizontalScroll(page);

  // Team: add a colleague.
  await page.getByRole("navigation", { name: "Portal" }).getByRole("link", { name: "Team" }).click();
  await expect(page.getByText(`${ownerEmail}`).first()).toBeVisible();
  await page.getByLabel("Email", { exact: true }).fill(`colleague-${RUN}@example.test`);
  await page.getByLabel("Role", { exact: true }).selectOption("accounts");
  await page.getByRole("button", { name: "Add and send invite" }).click();
  await expect(page.locator('form [role="status"]')).toContainText("Saved");
  await page.reload();
  const colleague = page.getByRole("listitem").filter({ hasText: `colleague-${RUN}@example.test` });
  await expect(colleague.getByText("Accounts · Invited, not signed in yet")).toBeVisible();
  await colleague.getByRole("button", { name: `Remove colleague-${RUN}@example.test` }).click();
  await expect(page.getByText("Access removed.")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: `colleague-${RUN}@example.test` })).toHaveCount(0);

  // The admin sees it all.
  const adminContext = await browser.newContext();
  await signInWithCookie(adminContext, E2E_ADMIN_EMAIL);
  const admin = await adminContext.newPage();
  await admin.goto(`/admin/buyers/${buyerId}`);
  await expect(admin.getByRole("region", { name: "Delivery locations" }).getByText("Mombasa, Kenya (port)")).toBeVisible();
  await expect(admin.getByText(`Buyer portal: ${ownerEmail} updated the company details.`)).toBeVisible();
  await expect(admin.getByLabel("Tax number")).toHaveValue("P051234567X");
  await admin.goto(`/admin/quotations/new?buyer=${buyerId}`);
  await expect(admin.getByLabel("Port of discharge (to)").locator("option:checked")).toHaveText(/Mombasa/);
  await adminContext.close();
});

test("a Viewer sees the company and team but cannot change them", async ({ browser }) => {
  const page = await portalPage(browser, viewerEmail);
  await page.goto("/portal/company");
  await expect(page.getByRole("link", { name: "Add a location" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save company details" })).toHaveCount(0);
  await expect(page.getByText("Only an Owner of your company can change these.")).toBeVisible();
  await page.goto("/portal/company/locations/new");
  await expect(page).toHaveURL(/\/portal\/company$/);
  await page.goto("/portal/team");
  await expect(page.getByText("Only an Owner of your company can add or remove people.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Remove/ })).toHaveCount(0);
});
