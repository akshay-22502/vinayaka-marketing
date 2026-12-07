import { expect, test } from "@playwright/test";
import { E2E_ADMIN_EMAIL } from "../../scripts/lib/e2e-users";
import { signInWithCookie } from "../support/admin-session";
import { expectNoHorizontalScroll, service, withTimeout } from "../support/admin-e2e";

// Quote maker (/admin/quotations) on a phone-sized screen, as the signed-in admin: pick a buyer
// (their details fill in), a product and grade, type the quantity and price, see the total, save,
// and download the PDF. The buyer is made with the service role and tagged with this run, and the
// afterEach removes it and its quotations.

const RUN = Date.now().toString(36);
const BUYER = `E2E Quote buyer ${RUN}`;
const PORT = `E2E Port ${RUN}`;

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test.beforeEach(async ({ context }) => {
  await signInWithCookie(context, E2E_ADMIN_EMAIL);
  const { error } = await service()
    .from("wholesale_buyers")
    .insert({ company: BUYER, country: "IN", contact_person: "R. Patel", email: `buyer-${RUN}@example.test`, phone: "+91 98250 00000", city: "Ahmedabad" });
  expect(error).toBeNull();
});

test.afterEach(async () => {
  await withTimeout(
    (async () => {
      const db = service();
      await db.from("sales_quotations").delete().like("company", `E2E %${RUN}`);
      await db.from("wholesale_buyers").delete().eq("company", BUYER);
      await db.from("ports").delete().eq("name", PORT);
    })(),
    10_000,
    "quotations cleanup",
  );
});

test("a visitor without a session is sent to the login page", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/admin/quotations");
  await expect(page).toHaveURL(/\/admin\/login/);
  const pdf = await page.request.get("/admin/quotations/4f9c6a5b-2b1e-4a7f-9c65-9e0d1b2a3f54/pdf", { maxRedirects: 0 });
  expect(pdf.status()).not.toBe(200);
  await context.close();
});

test("a quotation is made on the phone and downloads as a PDF", async ({ page }) => {
  await page.goto("/admin/quotations");
  await page.getByRole("link", { name: "New quotation" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "New quotation" })).toBeVisible();

  // Saving an empty form says what is missing.
  await page.getByRole("button", { name: "Save and make PDF" }).click();
  await expect(page.getByText("Enter the company")).toBeVisible();
  await expect(page.getByText("Choose the product", { exact: true })).toBeVisible();

  await page.getByLabel("Company").fill(BUYER);
  await expect(page.getByText(`Linked to ${BUYER} in Buyers`)).toBeVisible();
  await page.getByText("Contact details on the quotation").click();
  await expect(page.getByLabel("Contact person")).toHaveValue("R. Patel");
  await expect(page.getByLabel("Address")).toHaveValue("Ahmedabad, India");

  await page.getByLabel("Product", { exact: true }).selectOption({ label: "HDPE Geomembrane (Geomembrane)" });
  await page.getByLabel("Grade").selectOption({ label: "1.5 mm" });
  await page.getByLabel("How many m²").fill("25,000");
  await page.getByLabel("Price per m² (INR)").fill("68.50");
  await page.getByLabel("GST %").fill("18");
  await expect(page.getByText("INR 20,20,750.00")).toBeVisible();
  await expect(page.getByText("Rupees Twenty Lakh Twenty Thousand Seven Hundred Fifty Only")).toBeVisible();
  await page.getByLabel("Payment terms").fill("30% advance, 70% before dispatch");
  await page.getByLabel("Incoterm").selectOption("CIF");
  await page.getByLabel("Port of loading (from)").selectOption({ label: "Mundra, India (INMUN)" });
  await page.getByLabel("Port of discharge (to)").selectOption({ label: "Mombasa, Kenya (KEMBA)" });
  // A port we only ship from is not offered as a port of discharge.
  await expect(page.getByLabel("Port of discharge (to)").locator("option", { hasText: "Shanghai" })).toHaveCount(0);
  await page.getByLabel("Production time").fill("15-20 days after advance payment");
  await page.getByLabel("Delivery time").fill("18-22 days by sea");
  await expectNoHorizontalScroll(page);

  await page.getByRole("button", { name: "Save and make PDF" }).click();
  await expect(page.getByRole("heading", { level: 1, name: BUYER })).toBeVisible();
  await expect(page.getByText(/Saved as TTB-QT-\d{6}-\d{2}\. Your PDF is ready\./)).toBeVisible();
  await expectNoHorizontalScroll(page);

  const { data: saved } = await service()
    .from("sales_quotations")
    .select("quote_number, product_name, grade, buyer_id, incoterm, port_of_loading, port_of_discharge, production_time, delivery_time")
    .eq("company", BUYER)
    .single();
  expect(saved).toMatchObject({
    product_name: "HDPE Geomembrane",
    grade: "1.5 mm",
    incoterm: "CIF",
    port_of_loading: "Mundra, India",
    port_of_discharge: "Mombasa, Kenya",
    production_time: "15-20 days after advance payment",
    delivery_time: "18-22 days by sea",
  });
  expect(saved?.buyer_id).not.toBeNull();

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download PDF" }).click()]);
  expect(download.suggestedFilename()).toBe(`${saved?.quote_number} ${BUYER}.pdf`);
  const path = await download.path();
  const { readFile } = await import("node:fs/promises");
  const bytes = await readFile(path);
  expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");

  // The list shows it, with its total.
  await page.goto("/admin/quotations");
  await expect(page.getByRole("link", { name: BUYER })).toBeVisible();
  await expect(page.getByText("INR 20,20,750.00")).toBeVisible();
});

test("ports are listed by use, and a new port can be added, edited and deleted", async ({ page }) => {
  await page.goto("/admin/ports");
  await expect(page.getByRole("heading", { level: 1, name: "Ports" })).toBeVisible();
  await expect(page.getByText("Mombasa, Kenya")).toBeVisible();
  await expectNoHorizontalScroll(page);

  const add = page.getByRole("region", { name: "Add a port" });
  await add.getByLabel("Port name").fill(PORT);
  await add.getByLabel("Country").fill("Uganda");
  await add.getByLabel("Port code (UN/LOCODE)").fill("ug-x1");
  await add.getByRole("button", { name: "Add port" }).click();
  await expect(add.getByText("A port code is 5 letters, for example INMUN")).toBeVisible();
  await add.getByLabel("Port code (UN/LOCODE)").fill("");
  await add.getByRole("button", { name: "Add port" }).click();
  const item = page.getByRole("listitem").filter({ hasText: `${PORT}, Uganda` });
  await expect(item).toBeVisible();

  await item.getByText("Edit").click();
  await item.getByLabel("Notes").fill("Inland container depot");
  await item.getByRole("button", { name: "Save" }).click();
  await expect(item.getByText("Inland container depot").first()).toBeVisible();

  await item.getByRole("button", { name: "Delete" }).click();
  await item.getByRole("button", { name: /Yes, delete/ }).click();
  await expect(page.getByText(`${PORT}, Uganda`)).toHaveCount(0);
});
