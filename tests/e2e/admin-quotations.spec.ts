import { expect, test } from "@playwright/test";
import { E2E_ADMIN_EMAIL } from "../../scripts/lib/e2e-users";
import { signInWithCookie } from "../support/admin-session";
import { expectNoHorizontalScroll, service, withTimeout } from "../support/admin-e2e";

// Quote maker (/admin/quotations) on a phone-sized screen, as the signed-in admin: pick a buyer
// (their details fill in), two products (one with a grade), type the quantities and prices, see the
// total, save, and download the PDF. The buyer is made with the service role and tagged with this run, and the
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

  const lines = page.getByTestId("quotation-line");
  const first = lines.nth(0);
  await first.getByLabel("Product", { exact: true }).selectOption({ label: "HDPE Geomembrane (Geomembrane)" });
  await first.getByLabel("Grade").selectOption({ label: "1.5 mm" });
  await first.getByLabel("How many m²").fill("25,000");
  await first.getByLabel("Price per m² (INR)").fill("68.50");
  await page.getByLabel("GST %").fill("18");
  await expect(page.getByText("INR 20,20,750.00")).toBeVisible();
  await expect(page.getByText("Rupees Twenty Lakh Twenty Thousand Seven Hundred Fifty Only")).toBeVisible();

  // A second product: its amount shows on its line, and the total covers both.
  await page.getByRole("button", { name: "+ Add another product" }).click();
  await expect(lines).toHaveCount(2);
  const second = lines.nth(1);
  await second.getByLabel("Product", { exact: true }).selectOption({ label: "PP Biaxial Geogrid (Geogrid)" });
  // Counted in containers: the total m² is worked out (2 × 500).
  await second.getByLabel("Container size").selectOption({ label: "40 ft container" });
  await second.getByLabel("Containers").fill("2");
  await second.getByLabel("m² per container").fill("500");
  await expect(second.getByLabel("Total m²")).toHaveValue("1000");
  await second.getByLabel("Price per m² (INR)").fill("50");
  await expect(second.getByText("INR 50,000.00")).toBeVisible();
  await expect(page.getByText("INR 20,79,750.00")).toBeVisible();
  // A third line, removed again.
  await page.getByRole("button", { name: "+ Add another product" }).click();
  await expect(lines).toHaveCount(3);
  await page.getByRole("button", { name: "Remove product 3" }).click();
  await expect(lines).toHaveCount(2);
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
    .select("quote_number, buyer_id, incoterm, port_of_loading, port_of_discharge, production_time, delivery_time, sales_quotation_items(sort_order, product_name, grade, container_type, containers, sqm_per_container, quantity_sqm, price_per_sqm)")
    .eq("company", BUYER)
    .single();
  const savedLines = [...((saved?.sales_quotation_items ?? []) as { sort_order: number }[])].sort((a, b) => a.sort_order - b.sort_order);
  expect(savedLines).toEqual([
    { sort_order: 0, product_name: "HDPE Geomembrane", grade: "1.5 mm", container_type: null, containers: null, sqm_per_container: null, quantity_sqm: 25000, price_per_sqm: 68.5 },
    { sort_order: 1, product_name: "PP Biaxial Geogrid", grade: "", container_type: "40ft", containers: 2, sqm_per_container: 500, quantity_sqm: 1000, price_per_sqm: 50 },
  ]);
  expect(saved).toMatchObject({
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

  // The saved form shows both lines again.
  await expect(lines).toHaveCount(2);
  await expect(lines.nth(0).getByLabel("How many m²")).toHaveValue("25000");
  await expect(lines.nth(1).getByLabel("Containers")).toHaveValue("2");
  await expect(lines.nth(1).getByLabel("Total m²")).toHaveValue("1000");

  // The list shows it, with both products and its total.
  await page.goto("/admin/quotations");
  await expect(page.getByRole("link", { name: BUYER })).toBeVisible();
  await expect(page.getByText(/HDPE Geomembrane - 1\.5 mm · PP Biaxial Geogrid · 26,000/)).toBeVisible();
  await expect(page.getByText("INR 20,79,750.00")).toBeVisible();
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

test("a quotation is sent by email to any address, with its PDF attached", async ({ page }) => {
  const db = service();
  const buyer = await db.from("wholesale_buyers").select("id").eq("company", BUYER).single();
  const quote = await db
    .from("sales_quotations")
    .insert({ company: `E2E Mail ${RUN}`, buyer_id: buyer.data!.id, contact_person: "R. Patel", email: `buyer-${RUN}@example.test`, payment_terms: "100% advance" })
    .select("id, quote_number")
    .single();
  expect(quote.error).toBeNull();
  await db.from("sales_quotation_items").insert({ quotation_id: quote.data!.id, product_name: "PP biaxial geogrid", quantity_sqm: 5000, price_per_sqm: 40 });

  await page.goto(`/admin/quotations/${quote.data!.id}`);
  await expect(page.getByRole("link", { name: "Reply to an email" })).toHaveAttribute("href", `/admin/inbox?attach=${quote.data!.id}`);
  await page.getByRole("link", { name: "Send by email" }).click();
  await expect(page.getByLabel("To", { exact: true })).toHaveValue(`buyer-${RUN}@example.test`);
  await expect(page.getByLabel("Message")).toHaveValue(/Dear R\. Patel,/);
  await expect(page.getByRole("list", { name: "Attached" })).toContainText(quote.data!.quote_number);
  await expectNoHorizontalScroll(page);

  await page.getByLabel("To", { exact: true }).fill(`someone-${RUN}@example.test`);
  await page.getByLabel("Copy to (optional)").fill("not an address");
  await page.getByRole("button", { name: "Send email" }).click();
  await page.getByRole("button", { name: "Yes, send now" }).click();
  await expect(page.getByText("One of these is not a valid email address.")).toBeVisible();

  await page.getByLabel("Copy to (optional)").fill("");
  await page.getByRole("button", { name: "Send email" }).click();
  await page.getByRole("button", { name: "Yes, send now" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Email sent with the quotation attached" })).toBeVisible();
  const notes = await db.from("wholesale_buyer_notes").select("body").eq("buyer_id", buyer.data!.id);
  expect(notes.data?.[0]?.body).toContain(`Emailed quotation ${quote.data!.quote_number} to someone-${RUN}@example.test`);
});
