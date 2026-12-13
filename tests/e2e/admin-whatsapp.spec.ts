import { expect, test } from "@playwright/test";
import { E2E_ADMIN_EMAIL } from "../../scripts/lib/e2e-users";
import { signInWithCookie } from "../support/admin-session";
import { expectNoHorizontalScroll, service, withTimeout } from "../support/admin-e2e";

// WhatsApp campaigns (/admin/whatsapp): create a campaign for India buyers, see who has a usable
// WhatsApp number, tap Open WhatsApp (a wa.me link with the message filled in), and see the buyer
// move to Messaged and into their Campaign log. Undo puts them back.

const RUN = Date.now().toString(36);
const company = (tag: string) => `E2E ${tag} ${RUN}`;

test.beforeEach(async ({ context }) => {
  await signInWithCookie(context, E2E_ADMIN_EMAIL);
});

test.afterEach(async () => {
  await withTimeout(
    (async () => {
      await service().from("whatsapp_campaigns").delete().like("name", `E2E % ${RUN}`);
      await service().from("wholesale_buyers").delete().like("company", `E2E % ${RUN}`);
    })(),
    10_000,
    "WhatsApp campaign cleanup",
  );
});

test("a WhatsApp campaign lists buyers with a number and logs who was messaged", async ({ page, context }) => {
  const inserted = await service()
    .from("wholesale_buyers")
    .insert([
      // A batch insert sends every key for every row, so each row names them all.
      { company: company("wa"), country: "IN", whatsapp: "98765 43210", mobile: "", is_scam: false, contact_person: "Ram Kumar (CEO)" },
      { company: company("mobile"), country: "IN", whatsapp: "", mobile: "+91 99999 88888", is_scam: false, contact_person: "" },
      { company: company("none"), country: "IN", whatsapp: "", mobile: "", is_scam: false, contact_person: "" },
      { company: company("scam"), country: "IN", whatsapp: "98765 00000", mobile: "", is_scam: true, contact_person: "" },
      { company: company("uae"), country: "AE", whatsapp: "+971 50 123 4567", mobile: "", is_scam: false, contact_person: "" },
    ])
    .select("id, company");
  expect(inserted.error).toBeNull();
  const wa = inserted.data!.find((row) => row.company === company("wa"))!;

  await page.goto("/admin/whatsapp");
  await page.getByRole("link", { name: "New WhatsApp campaign" }).click();
  await page.getByLabel("Campaign name").fill(company("intro"));
  // Only the country box for the chosen audience shows.
  await expect(page.getByLabel("Supplier country")).toBeHidden();
  await page.getByLabel("Send to", { exact: true }).selectOption("suppliers");
  await expect(page.getByLabel("Supplier country")).toBeVisible();
  await expect(page.getByLabel("Buyer country")).toBeHidden();
  await page.getByLabel("Send to", { exact: true }).selectOption("buyers");
  await page.getByLabel("Buyer country").selectOption({ label: "India" });
  await page.getByRole("button", { name: "Save campaign" }).click();
  await expect(page.getByRole("heading", { level: 1, name: company("intro") })).toBeVisible();

  const toMessage = page.getByRole("region", { name: "To message" });
  const row = toMessage.getByRole("listitem").filter({ hasText: company("wa") });
  await expect(row.getByText("+919876543210")).toBeVisible();
  await expect(toMessage.getByRole("listitem").filter({ hasText: company("mobile") }).getByText("+919999988888")).toBeVisible();
  await expect(toMessage.getByText(company("none"))).toHaveCount(0);
  await expect(page.getByText(company("scam"))).toHaveCount(0);
  await expect(page.getByText(company("uae"))).toHaveCount(0);
  const link = row.getByRole("link", { name: "Open WhatsApp" });
  await expect(link).toHaveAttribute("href", /^https:\/\/wa\.me\/919876543210\?text=Hello%20Ram%2C/);
  await expectNoHorizontalScroll(page);

  // Tapping opens WhatsApp in a new tab (stopped here) and records the buyer.
  await context.route("https://wa.me/**", (route) => route.fulfill({ status: 200, body: "WhatsApp" }));
  const popup = context.waitForEvent("page");
  await link.click();
  await (await popup).close();
  const messaged = page.getByRole("region", { name: "Messaged" });
  await expect(messaged.getByRole("link", { name: company("wa") })).toBeVisible();
  await expect(toMessage.getByText(company("wa"))).toHaveCount(0);

  await page.goto(`/admin/buyers/${wa.id}?tab=campaigns`);
  await expect(page.getByRole("link", { name: company("intro") })).toBeVisible();

  await page.goto("/admin/whatsapp");
  await page.getByRole("link", { name: company("intro") }).click();
  await page.getByRole("region", { name: "Messaged" }).getByRole("button", { name: "Not sent? Undo" }).click();
  await expect(page.getByRole("region", { name: "To message" }).getByRole("link", { name: company("wa") })).toBeVisible();
});

test("a WhatsApp campaign can go only to contractors", async ({ page }) => {
  const db = service();
  const types = await db.from("buyer_types").select("id, name").in("name", ["Contractor", "Trader"]);
  expect(types.error).toBeNull();
  const contractor = types.data!.find((type) => type.name === "Contractor")!;
  const trader = types.data!.find((type) => type.name === "Trader")!;
  const inserted = await db.from("wholesale_buyers").insert([
    { company: company("contractor"), country: "AE", whatsapp: "+971 50 111 2222", mobile: "", is_scam: false, contact_person: "", buyer_type_id: contractor.id },
    { company: company("trader"), country: "AE", whatsapp: "+971 50 333 4444", mobile: "", is_scam: false, contact_person: "", buyer_type_id: trader.id },
    { company: company("no type"), country: "AE", whatsapp: "+971 50 555 6666", mobile: "", is_scam: false, contact_person: "", buyer_type_id: null },
  ]);
  expect(inserted.error).toBeNull();

  await page.goto("/admin/whatsapp/new");
  await page.getByLabel("Campaign name").fill(company("contractors"));
  await page.getByLabel("Buyer country").selectOption({ label: "UAE" });
  await page.getByRole("group", { name: "Only these buyer types" }).getByLabel("Contractor").check();
  await page.getByRole("button", { name: "Save campaign" }).click();
  await expect(page.getByRole("heading", { level: 1, name: company("contractors") })).toBeVisible();
  await expect(page.getByText("UAE · Not contacted · Contractor")).toBeVisible();

  const toMessage = page.getByRole("region", { name: "To message" });
  await expect(toMessage.getByRole("link", { name: company("contractor") })).toBeVisible();
  await expect(toMessage.getByRole("link", { name: company("trader") })).toHaveCount(0);
  await expect(toMessage.getByRole("link", { name: company("no type") })).toHaveCount(0);
});
