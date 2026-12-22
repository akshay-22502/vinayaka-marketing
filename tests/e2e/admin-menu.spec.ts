import { expect, test } from "@playwright/test";
import { E2E_ADMIN_EMAIL } from "../../scripts/lib/e2e-users";
import { signInWithCookie } from "../support/admin-session";
import { expectNoHorizontalScroll, service, withTimeout } from "../support/admin-e2e";

// Getting around the admin: Find in the menu, and the tab bar and menu on a phone. The buyer and
// the call log are made with the service role and deleted after each test.

const RUN = Date.now().toString(36);
const company = `E2E menu ${RUN}`;

test.beforeEach(async ({ context }) => {
  await signInWithCookie(context, E2E_ADMIN_EMAIL);
  const made = await service().from("wholesale_buyers").insert({ company, country: "AE", city: "Dubai", phone: "+971 50 123 4567" });
  expect(made.error).toBeNull();
});

test.afterEach(async () => {
  await withTimeout((async () => void (await service().from("wholesale_buyers").delete().eq("company", company)))(), 10_000, "buyer cleanup");
});

test("Find opens with the keyboard and goes to a buyer or a page", async ({ page }) => {
  await page.goto("/admin/products");
  await expect(page.getByRole("button", { name: "Find a company or page" })).toBeVisible();
  await page.keyboard.press("Control+k");
  const find = page.getByRole("dialog", { name: "Find" });
  await find.getByRole("combobox").fill(company);
  await expect(find.getByRole("option", { name: new RegExp(company) })).toContainText("Dubai");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: company })).toBeVisible();

  await page.getByRole("button", { name: "Find a company or page" }).click();
  await find.getByRole("combobox").fill("price tracker");
  await find.getByRole("option", { name: /Price tracker/ }).click();
  await expect(page).toHaveURL(/\/admin\/prices$/);
  await expect(find).toBeHidden();
});

test("on a phone the tab bar has the main pages and the menu has the rest", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/admin");
  const tabs = page.getByRole("navigation", { name: "Main pages" });
  await tabs.getByRole("link", { name: "Buyers" }).click();
  await expect(page).toHaveURL(/\/admin\/buyers$/);
  await expect(tabs.getByRole("link", { name: "Buyers" })).toHaveAttribute("aria-current", "page");

  // A buyer with a number can be called from the list.
  await expect(page.getByRole("link", { name: `Phone ${company}` })).toHaveAttribute("href", /^tel:/);
  await expectNoHorizontalScroll(page);

  await tabs.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Admin" })).toBeHidden();
});
