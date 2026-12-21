import { createHash } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { E2E_ADMIN_EMAIL } from "../../scripts/lib/e2e-users";
import { signInWithCookie } from "../support/admin-session";
import { expectNoHorizontalScroll, service, withTimeout } from "../support/admin-e2e";

// The supplier portal: the admin adds a product and gives a login on the supplier's page, the
// supplier's person signs in at /supplier with an emailed code and saves prices, and the admin sees
// the current price, when it was updated and the history, and can take the login away. The e2e
// server only logs emails, so the test stores a code it knows, the way the server does.

const RUN = Date.now().toString(36);
const supplierName = `E2E supplier portal ${RUN}`;
const memberEmail = `supplier-${RUN}@example.test`;

async function knownCode(email: string, code: string): Promise<void> {
  const { error } = await service().rpc("create_portal_login_code", {
    p_email: email,
    p_code_hash: createHash("sha256").update(`supplier:${email}:${code}`).digest("hex"),
    p_ttl_seconds: 600,
  });
  if (error) throw new Error(error.message);
}

async function signIn(page: Page, email: string, code = "135790"): Promise<void> {
  await page.goto(`/supplier/login?email=${encodeURIComponent(email)}`);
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
      await service().from("suppliers").delete().eq("name", supplierName);
      await service().from("portal_login_codes").delete().eq("email", memberEmail);
    })(),
    10_000,
    "supplier portal cleanup",
  );
});

test("the admin adds a product and a login, the supplier updates prices, and the admin sees them with history", async ({ browser }) => {
  const created = await service().from("suppliers").insert({ name: supplierName, country: "China" }).select("id").single();
  expect(created.error).toBeNull();
  const supplierId = (created.data as { id: string }).id;
  const product = await service().from("products").select("id, name").order("name").limit(1).single();
  const productName = (product.data as { name: string }).name;

  // Admin: add a product and give a login.
  const adminContext = await browser.newContext();
  await signInWithCookie(adminContext, E2E_ADMIN_EMAIL);
  const admin = await adminContext.newPage();
  await admin.goto(`/admin/suppliers/${supplierId}`);
  const products = admin.getByRole("region", { name: "Products and prices" });
  await expect(products.getByText("No products on this supplier's list yet.")).toBeVisible();
  await products.getByLabel("Product", { exact: true }).selectOption({ index: 1 });
  await products.getByLabel("Note for the supplier").fill("5.95 m x 50 m rolls");
  await products.getByRole("button", { name: "Add product" }).click();
  await expect
    .poll(async () => (await service().from("supplier_products").select("id").eq("supplier_id", supplierId)).data?.length ?? 0, { timeout: 15_000 })
    .toBe(1);

  const logins = admin.getByRole("region", { name: "Supplier portal logins" });
  await logins.getByLabel("Email", { exact: true }).fill(memberEmail);
  await logins.getByLabel("Their name").fill("Ms. Li");
  await logins.getByRole("button", { name: "Give login and email invite" }).click();
  await expect
    .poll(async () => (await service().from("supplier_portal_members").select("id").eq("email", memberEmail)).data?.length ?? 0, { timeout: 15_000 })
    .toBe(1);
  await admin.reload();
  await expect(logins.getByText("Invited, not signed in yet", { exact: false })).toBeVisible();
  await expect(products.getByText("No price yet")).toBeVisible();

  // Supplier: sign in and add two prices.
  const supplierContext = await browser.newContext();
  const supplier = await supplierContext.newPage();
  await signIn(supplier, memberEmail);
  await expect(supplier).toHaveURL(/\/supplier$/);
  await expect(supplier.getByRole("heading", { level: 1, name: "Your products and prices" })).toBeVisible();
  await expect(supplier.getByRole("banner").getByText(supplierName)).toBeVisible();
  await expect(supplier.getByText("5.95 m x 50 m rolls")).toBeVisible();
  await expect(supplier.getByText("No price yet. Please add your price.")).toBeVisible();

  await supplier.getByLabel("Price", { exact: true }).fill("1.15");
  await supplier.getByLabel("Currency").selectOption("USD");
  await supplier.getByLabel("Port or place").fill("Qingdao");
  await supplier.getByRole("button", { name: "Save price" }).click();
  await expect
    .poll(async () => (await service().from("supplier_rates").select("id").eq("supplier_id", supplierId)).data?.length ?? 0, { timeout: 15_000 })
    .toBe(1);
  await supplier.reload();
  await expect(supplier.getByText("USD 1.15 / m²").first()).toBeVisible();

  await supplier.getByText("Update price").click();
  await supplier.getByLabel("Price", { exact: true }).fill("1.2");
  await supplier.getByRole("button", { name: "Save new price" }).click();
  await expect
    .poll(async () => (await service().from("supplier_rates").select("id").eq("supplier_id", supplierId)).data?.length ?? 0, { timeout: 15_000 })
    .toBe(2);
  await supplier.reload();
  await expect(supplier.getByText("USD 1.2 / m²", { exact: false }).first()).toBeVisible();
  await expect(supplier.getByText("Price history (2)")).toBeVisible();
  await supplier.setViewportSize({ width: 375, height: 800 });
  await expectNoHorizontalScroll(supplier);

  // The supplier cannot open the buyer portal (the admin panel is checked at the end: it signs them out).
  await supplier.goto("/portal");
  await expect(supplier).toHaveURL(/\/portal\/login\?error=no-access/);

  // Admin: current price, who and when, the change, the history and the Supplier rates page.
  await admin.reload();
  await expect(products.getByText("USD 1.2 / m²")).toBeVisible();
  await expect(products.getByText("today")).toBeVisible();
  await expect(products.getByText("by Ms. Li")).toBeVisible();
  await expect(logins.getByText("Active · Last signed in", { exact: false })).toBeVisible();

  await admin.goto(`/admin/suppliers/${supplierId}/history`);
  await expect(admin.getByRole("heading", { level: 1, name: "Supplier portal history" })).toBeVisible();
  await expect(admin.getByText("(was USD 1.15 / m²)", { exact: false })).toBeVisible();
  await expect(admin.getByText("First price", { exact: false })).toBeVisible();
  await expect(admin.getByText("Login given:", { exact: false })).toBeVisible();
  await expect(admin.getByText("Signed in:", { exact: false })).toBeVisible();
  await expect(admin.getByText("Product added:", { exact: false })).toBeVisible();

  await admin.goto("/admin/supplier-rates");
  const group = admin.getByRole("region", { name: productName });
  await expect(group.getByRole("link", { name: supplierName, exact: true })).toBeVisible();
  await expect(group.getByText("USD 1.2 / m²")).toBeVisible();

  // Admin removes the login: the supplier is out on their next page.
  await admin.goto(`/admin/suppliers/${supplierId}`);
  await logins.getByRole("button", { name: "Remove login" }).click();
  await expect(admin.getByText("Login removed.", { exact: false })).toBeVisible();
  await supplier.goto("/supplier");
  await expect(supplier).toHaveURL(/\/supplier\/login\?error=no-access/);
  await supplier.goto("/admin/suppliers");
  await expect(supplier).toHaveURL(/\/admin\/login/);

  await adminContext.close();
  await supplierContext.close();
});
