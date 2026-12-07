import { createHash } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { E2E_ADMIN_EMAIL } from "../../scripts/lib/e2e-users";
import { signInWithCookie } from "../support/admin-session";
import { expectNoHorizontalScroll, service, withTimeout } from "../support/admin-e2e";

// The buyer portal's first step: the admin invites a person at a buyer from the buyer's page, the
// person signs in at /portal with an emailed code and sees their company, and loses access when the
// admin removes it. The e2e server only logs emails, so the test stores a code it knows, the same way
// the server does.

const RUN = Date.now().toString(36);
const company = `E2E portal ${RUN}`;
const memberEmail = `portal-${RUN}@example.test`;

async function knownCode(email: string, code: string): Promise<void> {
  const { error } = await service().rpc("create_portal_login_code", {
    p_email: email,
    p_code_hash: createHash("sha256").update(`portal:${email}:${code}`).digest("hex"),
    p_ttl_seconds: 600,
  });
  if (error) throw new Error(error.message);
}

async function signIntoPortal(page: Page, email: string, code = "246810"): Promise<void> {
  await page.goto("/portal/login");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in code" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Check your email" })).toBeVisible();
  await knownCode(email, code);
  await page.getByLabel("Code").fill(code);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test.beforeEach(async () => {
  await service().from("rate_limits").delete().neq("key", "");
});

test.afterAll(async () => {
  await withTimeout(
    (async () => {
      await service().from("wholesale_buyers").delete().eq("company", company);
      await service().from("portal_login_codes").delete().eq("email", memberEmail);
    })(),
    10_000,
    "portal cleanup",
  );
});

test("the admin invites a buyer, who signs in with a code, sees only their company, and loses access when removed", async ({ browser }) => {
  const created = await service().from("wholesale_buyers").insert({ company, country: "IN" }).select("id").single();
  expect(created.error).toBeNull();
  const buyerId = (created.data as { id: string }).id;

  // Admin: invite from the buyer's page.
  const adminContext = await browser.newContext();
  await signInWithCookie(adminContext, E2E_ADMIN_EMAIL);
  const admin = await adminContext.newPage();
  await admin.goto(`/admin/buyers/${buyerId}`);
  const portal = admin.getByRole("region", { name: "Buyer portal" });
  await expect(portal.getByText("Nobody has portal access yet.")).toBeVisible();

  // (The admin's own email is refused by the database: tests/db/portal.test.ts.)
  await portal.getByLabel("Email", { exact: true }).fill(memberEmail);
  await portal.getByLabel("Their name").fill("Ravi Kumar");
  await portal.getByLabel("Role", { exact: true }).selectOption("owner");
  await portal.getByRole("button", { name: "Send invite" }).click();
  // Forms on the buyer page sometimes stay on "Saving…" in this sandbox after the save is done (the
  // notes form too: admin-buyers.spec.ts), so wait for the saved row, then reload.
  await expect
    .poll(async () => (await service().from("portal_members").select("id").eq("email", memberEmail)).data?.length ?? 0, { timeout: 15_000 })
    .toBe(1);
  await admin.reload();
  await expect(portal.getByText("Owner · Invited, not signed in yet")).toBeVisible();

  // Buyer: sign in with the code.
  const buyerContext = await browser.newContext();
  const buyer = await buyerContext.newPage();
  await signIntoPortal(buyer, memberEmail);
  await expect(buyer).toHaveURL(/\/portal$/);
  await expect(buyer.getByRole("heading", { level: 1, name: "Welcome" })).toBeVisible();
  await expect(buyer.getByRole("banner").getByText(company)).toBeVisible();
  await buyer.setViewportSize({ width: 375, height: 800 });
  await expectNoHorizontalScroll(buyer);

  // The buyer cannot open the admin panel.
  await buyer.goto("/admin/buyers");
  await expect(buyer).toHaveURL(/\/admin\/login/);

  // Admin sees the sign-in, then removes access.
  await admin.reload();
  await expect(portal.getByText(/Owner · Active · Last signed in/)).toBeVisible();
  await portal.getByRole("button", { name: "Remove access" }).click();
  await expect
    .poll(async () => (await service().from("portal_members").select("status").eq("email", memberEmail).single()).data?.status, { timeout: 15_000 })
    .toBe("removed");
  await admin.goto(`/admin/buyers/${buyerId}`);
  await expect(portal.getByText("Owner · Access removed")).toBeVisible();

  // The buyer signs in again (the admin visit above signed them out) and is refused.
  await buyer.goto("/portal");
  await expect(buyer).toHaveURL(/\/portal\/login/);
  await signIntoPortal(buyer, memberEmail, "135790");
  await expect(buyer.locator("main [role=\"alert\"]")).toContainText("expired");

  await adminContext.close();
  await buyerContext.close();
});

test("an email without portal access gets the same answer, and no code works for it", async ({ page }) => {
  const stranger = `nobody-${RUN}@example.test`;
  await page.goto("/portal/login");
  await page.getByLabel("Email").fill(stranger);
  await page.getByRole("button", { name: "Email me a sign-in code" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Check your email" })).toBeVisible();
  await page.getByLabel("Code").fill("123456");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("main [role=\"alert\"]")).toContainText("expired");
});

test("signed-out visitors are sent to the portal login", async ({ page }) => {
  await page.goto("/portal");
  await expect(page).toHaveURL(/\/portal\/login$/);
  await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
});
