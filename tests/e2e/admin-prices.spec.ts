import { expect, test } from "@playwright/test";
import { E2E_ADMIN_EMAIL } from "../../scripts/lib/e2e-users";
import { signInWithCookie } from "../support/admin-session";
import { expectNoHorizontalScroll, service, withTimeout } from "../support/admin-e2e";

// Price tracker (/admin/prices) on a phone-sized screen, as the signed-in admin: yesterday's
// geogrid rate is there, today's two rates (INR FOB Mundra and USD CIF Khor Fakkan) go in with one
// save, and the latest rates show the change and the message to paste into WhatsApp. Every rate
// made here carries this run's tag in its notes, and the afterEach removes them.

const RUN = `E2E ${Date.now().toString(36)}`;

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

function isoDay(offsetDays: number): string {
  return new Date(Date.now() + 330 * 60_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

test.beforeEach(async ({ context }) => {
  await signInWithCookie(context, E2E_ADMIN_EMAIL);
  const db = service();
  const product = await db.from("products").select("id, name").eq("name", "PP Biaxial Geogrid").single();
  expect(product.error).toBeNull();
  const grade = await db.from("spec_models").select("id, code").eq("product_id", product.data!.id).eq("code", "BX3030").single();
  const mundra = await db.from("ports").select("id").eq("name", "Mundra").single();
  const { error } = await db.from("price_rates").insert({
    rate_date: isoDay(-1),
    product_id: product.data!.id,
    product_name: product.data!.name,
    spec_model_id: grade.data!.id,
    grade: "BX3030",
    price: 59,
    currency: "INR",
    incoterm: "FOB",
    port_id: mundra.data!.id,
    place: "Mundra",
    notes: RUN,
  });
  expect(error).toBeNull();
});

test.afterEach(async () => {
  await withTimeout((async () => void (await service().from("price_rates").delete().eq("notes", RUN)))(), 10_000, "price rates cleanup");
});

test("a visitor without a session is sent to the login page", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/admin/prices");
  await expect(page).toHaveURL(/\/admin\/login/);
  await context.close();
});

test("adds today's rates and shows the latest with the change", async ({ page }) => {
  await page.goto("/admin/prices");
  await expect(page.getByRole("heading", { name: "Price tracker" })).toBeVisible();
  const latest = page.getByRole("region", { name: /Latest rates/ });
  await expect(latest).toContainText("PP Biaxial Geogrid BX3030");
  await expect(latest).toContainText("INR 59 / m²");

  const add = page.getByRole("region", { name: "Add today's rates" });
  await add.getByLabel("Product", { exact: true }).selectOption({ label: "PP Biaxial Geogrid" });
  await add.getByLabel("Grade", { exact: true }).selectOption({ label: "BX3030" });

  const first = add.getByRole("group", { name: "Rate 1" });
  await first.getByLabel("Price").fill("61");
  await first.getByLabel("Port").selectOption({ label: "Mundra, India" });

  await add.getByRole("button", { name: "+ Add another rate" }).click();
  const second = add.getByRole("group", { name: "Rate 2" });
  await expect(second.getByLabel("Currency")).toHaveValue("USD");
  await expect(second.getByLabel("Terms")).toHaveValue("CIF");
  await second.getByLabel("Price").fill("1.15");
  await second.getByLabel("Port").selectOption({ label: "Khor Fakkan, UAE" });
  await add.getByLabel("Notes").fill(RUN);
  await page.screenshot({ path: "test-results/prices-form-phone.png", fullPage: true });
  await add.getByRole("button", { name: "Save rates" }).click();

  await expect(latest).toContainText("INR 61 / m²");
  await expect(latest).toContainText("FOB Mundra");
  await expect(latest).toContainText("USD 1.15 / m²");
  await expect(latest).toContainText("CIF Khor Fakkan");
  await expect(latest).toContainText("▲ +2");
  await expect(latest).not.toContainText("INR 59 / m²");
  await expect(latest.locator("pre")).toContainText("PP Biaxial Geogrid BX3030\n- INR 61 / m² FOB Mundra\n- USD 1.15 / m² CIF Khor Fakkan");

  const history = page.getByRole("region", { name: /History/ });
  await expect(history).toContainText("INR 59 / m²");
  await expectNoHorizontalScroll(page);
  await page.screenshot({ path: "test-results/prices-latest-phone.png", fullPage: true });
});

test("needs a product and a price", async ({ page }) => {
  await page.goto("/admin/prices");
  const add = page.getByRole("region", { name: "Add today's rates" });
  await add.getByRole("button", { name: "Save rates" }).click();
  await expect(add.getByText("Choose the product", { exact: true })).toBeVisible();
  await expect(add.getByText("Enter the price", { exact: true })).toBeVisible();
});
