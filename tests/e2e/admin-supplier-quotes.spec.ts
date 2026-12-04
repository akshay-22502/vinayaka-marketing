import { expect, test } from "@playwright/test";
import { E2E_ADMIN_EMAIL } from "../../scripts/lib/e2e-users";
import { signInWithCookie } from "../support/admin-session";
import { expectNoHorizontalScroll, service, withTimeout } from "../support/admin-e2e";

// Supplier quotes (/admin/supplier-quotes) on a phone-sized screen, as the signed-in admin: a
// comparison with a rupee quote delivered to Mundra and a yuan quote per kg FOB Qingdao plus our
// freight, ranked per m² in US dollars, then a purchase started from the winner. The suppliers are
// made with the service role and tagged with this run, and the afterEach removes everything.

const RUN = Date.now().toString(36);
const INDIA = `E2E India maker ${RUN}`;
const CHINA = `E2E China maker ${RUN}`;
const TITLE = `E2E HDPE 1.5 mm ${RUN}`;

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test.beforeEach(async ({ context }) => {
  await signInWithCookie(context, E2E_ADMIN_EMAIL);
  const { error } = await service()
    .from("suppliers")
    .insert([
      { name: INDIA, country: "India" },
      { name: CHINA, country: "China" },
    ]);
  expect(error).toBeNull();
});

test.afterEach(async () => {
  await withTimeout(
    (async () => {
      const db = service();
      await db.from("quote_comparisons").delete().eq("title", TITLE);
      const { data } = await db.from("suppliers").select("id").like("name", `E2E % ${RUN}`);
      const ids = (data ?? []).map((row) => row.id as string);
      if (ids.length === 0) return;
      await db.from("supplier_quotes").delete().in("supplier_id", ids);
      await db.from("purchases").delete().in("supplier_id", ids);
      await db.from("suppliers").delete().in("id", ids);
    })(),
    10_000,
    "supplier quotes cleanup",
  );
});

test("a visitor without a session is sent to the login page", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/admin/supplier-quotes");
  await expect(page).toHaveURL(/\/admin\/login/);
  await context.close();
});

test("quotes in rupees and yuan are ranked per m² in one currency, and the winner starts a purchase", async ({ page }) => {
  await page.goto("/admin/supplier-quotes");
  await page.getByRole("link", { name: "New comparison" }).click();
  await page.getByLabel("What is being quoted").fill(TITLE);
  await page.getByLabel("Standard").fill("GRI-GM13");
  await page.getByLabel("Quantity needed (m²)").fill("22,400");
  await page.getByLabel("1 USD in INR").fill("85");
  await page.getByRole("button", { name: "Save and add quotes" }).click();
  await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible();

  // India: ₹136 a m² FOR Mundra = US$1.60.
  await page.getByRole("link", { name: "Add a quote" }).click();
  await page.getByLabel("Supplier", { exact: true }).selectOption({ label: `${INDIA} (India)` });
  await page.getByLabel("Price", { exact: true }).fill("136");
  await page.getByLabel("Currency", { exact: true }).selectOption("INR");
  await page.getByLabel("Roll width (m)").fill("8");
  await page.getByLabel("Roll length (m)").fill("140");
  await page.getByLabel("Delivery terms").selectOption("FOR");
  await page.getByLabel("Port or place").fill("Mundra");
  await page.getByLabel("Lead time (days)").fill("15");
  await page.getByLabel("Meets GRI-GM13").selectOption("yes");
  await page.getByRole("button", { name: "Save and compare" }).click();
  await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible();

  // China: ¥7.2 a kg at 1,410 g/m² FOB Qingdao, plus US$2,240 of freight a container (in yuan).
  // Without the yuan rate it cannot be priced yet.
  await page.getByRole("link", { name: "Add a quote" }).click();
  await page.getByLabel("Supplier", { exact: true }).selectOption({ label: `${CHINA} (China)` });
  await page.getByLabel("Price", { exact: true }).fill("7.2");
  await page.getByLabel("Currency", { exact: true }).selectOption("CNY");
  await page.getByLabel("Price is").selectOption("kg");
  await page.getByLabel("Roll width (m)").fill("8");
  await page.getByLabel("Roll length (m)").fill("140");
  await page.getByRole("button", { name: "Save and compare" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "A price per kg or per tonne needs the weight in g/m²" })).toBeVisible();
  await page.getByLabel("Weight (g/m²)").fill("1410");
  await page.getByLabel("Delivery terms").selectOption("FOB");
  await page.getByLabel("Port or place").fill("Qingdao");
  await page.getByLabel("Rolls per container").fill("20");
  await page.getByLabel("Our extra cost per container").fill("16128");
  await page.getByLabel("Lead time (days)").fill("25");
  await page.getByRole("button", { name: "Save and compare" }).click();

  const ranking = page.getByRole("region", { name: "Cheapest first" });
  await expect(page.getByText("Add the exchange rate for CNY")).toBeVisible();
  await expect(ranking.getByText("To compare this quote fully, add: USD to CNY exchange rate.")).toBeVisible();

  await page.getByLabel("1 USD in CNY").fill("7.2");
  await page.getByRole("region", { name: "Comparison details and exchange rates" }).getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Add the exchange rate for CNY")).toHaveCount(0);

  // ¥7.2 × 1.41 kg = ¥10.152 = US$1.41 a m², plus ¥16,128 / 22,400 m² = ¥0.72 = US$0.10: US$1.51.
  const cards = ranking.getByRole("listitem");
  await expect(cards.first()).toContainText(CHINA);
  await expect(cards.first()).toContainText("Best price");
  await expect(cards.first()).toContainText("$1.51 / m²");
  await expect(cards.nth(1)).toContainText(INDIA);
  await expect(cards.nth(1)).toContainText("$1.60 / m²");
  await expect(cards.nth(1)).toContainText("15 days · fastest");
  await expect(page.getByRole("region", { name: "Quotes side by side, scrolls sideways" })).toContainText("$33,824");
  await expectNoHorizontalScroll(page);

  // The winner starts a purchase: 22,400 m² is 20 rolls, at ¥10.152 a m².
  await cards.first().getByRole("link", { name: "Open quote" }).click();
  await expect(page.getByLabel("Rolls", { exact: true })).toHaveValue("20");
  await expect(page.getByLabel("Exchange rate (1 CNY in INR or AED)")).toHaveValue("11.8056");
  await page.getByRole("button", { name: "Start the purchase" }).click();
  await expect(page).toHaveURL(/\/admin\/purchases\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(CHINA);
  const products = page.getByRole("region", { name: "Products" });
  await expect(products.getByText(TITLE)).toBeVisible();
  await expect(products.getByText("20 rolls").first()).toBeVisible();

  // Back on the comparison the quote is accepted and linked.
  await page.goto("/admin/supplier-quotes");
  await page.getByRole("link", { name: new RegExp(TITLE) }).click();
  await expect(cards.first()).toContainText("Accepted");
  await expect(cards.first().getByRole("link", { name: "See the purchase" })).toBeVisible();

  // The supplier's page lists the quote.
  await cards.nth(1).getByRole("link", { name: "Open quote" }).click();
  await page.getByRole("link", { name: "Supplier’s page" }).click();
  await expect(page.getByRole("region", { name: "Quotes" }).getByRole("link", { name: TITLE })).toBeVisible();
});
