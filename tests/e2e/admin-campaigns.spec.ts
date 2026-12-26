import { expect, test } from "@playwright/test";
import { E2E_ADMIN_EMAIL } from "../../scripts/lib/e2e-users";
import { signInWithCookie } from "../support/admin-session";
import { openFilter } from "../support/filters";
import { expectNoHorizontalScroll, service, withTimeout } from "../support/admin-e2e";

// Email campaigns (/admin/campaigns), as the signed-in admin: create a campaign for India buyers,
// choose a template, preview it for a buyer, send it (the e2e build has no Resend key and
// ALLOW_DEV_FALLBACKS, so emails are logged, not sent), and see it in the buyer's Campaign log. Then
// the buyer unsubscribes from the link in the email.

const RUN = Date.now().toString(36);
const company = (tag: string) => `E2E ${tag} ${RUN}`;

test.beforeEach(async ({ context }) => {
  await signInWithCookie(context, E2E_ADMIN_EMAIL);
});

test.afterEach(async () => {
  await withTimeout(
    (async () => {
      await service().from("email_campaigns").delete().like("name", `E2E % ${RUN}`);
      await service().from("wholesale_buyers").delete().like("company", `E2E % ${RUN}`);
      await service().from("suppliers").delete().like("name", `E2E % ${RUN}`);
    })(),
    10_000,
    "campaign cleanup",
  );
});

test("a campaign is previewed with a chosen template, sent, and the buyer can unsubscribe", async ({ page }) => {
  const db = service();
  const inserted = await db
    .from("wholesale_buyers")
    .insert([
      { company: company("emailed"), country: "IN", email: `buyer-${RUN}@example.com`, contact_person: "Ram Kumar (CEO)" },
      { company: company("no email"), country: "IN", email: "", contact_person: "" },
      { company: company("uae"), country: "AE", email: `uae-${RUN}@example.com`, contact_person: "" },
    ])
    .select("id, company, unsubscribe_token");
  expect(inserted.error).toBeNull();
  const emailed = inserted.data!.find((row) => row.company === company("emailed"))!;

  await page.goto("/admin/campaigns/new");
  await page.getByLabel("Campaign name").fill(company("intro"));
  await page.getByLabel("Buyer country (buyer campaigns)").selectOption({ label: "India" });
  await page.getByRole("button", { name: "Save campaign" }).click();
  await expect(page.getByRole("heading", { level: 1, name: company("intro") })).toBeVisible();

  // The UAE buyer is not in it; the India buyer without an email is listed for a call instead.
  await page.getByText(/Show the (\d+ buyers|buyer) with no email address/).click();
  await expect(page.getByRole("link", { name: company("no email") })).toBeVisible();
  await expect(page.getByRole("link", { name: company("uae") })).toHaveCount(0);

  await page.getByRole("link", { name: "Send campaign" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Send campaign" })).toBeVisible();
  await page.getByRole("link", { name: /Personal letter/ }).click();

  await page.getByLabel("Preview as").selectOption({ label: company("emailed") });
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page.getByText(`Subject: Geogrid and geosynthetics supply for ${company("emailed")}`)).toBeVisible();
  const preview = page.frameLocator(`iframe[title^="Preview of Personal letter"]`);
  await expect(preview.getByText("Hi Ram,")).toBeVisible();
  await expect(preview.getByRole("link", { name: "unsubscribe here" })).toHaveAttribute("href", /\/unsubscribe\?t=/);
  await expectNoHorizontalScroll(page);

  await page.getByRole("button", { name: /^Send to \d+ buyers?$/ }).click();
  await page.getByRole("button", { name: "Yes, send now" }).click();
  await expect(page.getByRole("status").filter({ hasText: /Sent to \d+ buyers?/ })).toBeVisible();

  // A campaign fills the Campaign log only: the company status and notes stay as they were.
  const buyer = await db.from("wholesale_buyers").select("status, campaign_status").eq("id", emailed.id).single();
  expect(buyer.data).toEqual({ status: "not_contacted", campaign_status: "sent" });
  const notes = await db.from("wholesale_buyer_notes").select("body").eq("buyer_id", emailed.id);
  expect(notes.data).toEqual([]);

  // The email carries a tracking token: opening the image counts an open, a link counts a click and
  // redirects to our own site, and the campaign page and dashboard show it.
  const recipient = await db.from("email_campaign_recipients").select("tracking_token, tracked").eq("buyer_id", emailed.id).single();
  expect(recipient.data?.tracked).toBe(true);
  const trackingToken = recipient.data!.tracking_token as string;
  const image = await page.request.get(`/api/email/open/${trackingToken}`);
  expect(image.headers()["content-type"]).toBe("image/gif");
  const click = await page.request.get(`/api/email/click/${trackingToken}?u=${encodeURIComponent("https://evil.example/")}`, { maxRedirects: 0 });
  expect(click.status()).toBe(302);
  expect(new URL(click.headers()["location"]).hostname).not.toBe("evil.example");
  await page.reload();
  await expect(page.getByTestId("email-stat-opened")).toHaveText("1");
  await expect(page.getByTestId("email-stat-open-rate")).toHaveText("100%");
  await expect(page.getByText("Clicked", { exact: true }).first()).toBeVisible();

  // Sending again reaches nobody new.
  await expect(page.getByRole("link", { name: /^Send/ })).toHaveCount(0);
  await expect(page.getByText(company("emailed")).first()).toBeVisible();

  // The buyer unsubscribes from the link in the email.
  await page.goto(`/unsubscribe?t=${emailed.unsubscribe_token}`);
  await page.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(page.getByRole("status")).toContainText("You are unsubscribed");
  const after = await db.from("wholesale_buyers").select("email_opt_out").eq("id", emailed.id).single();
  expect(after.data?.email_opt_out).toBe(true);
});

test("a supplier campaign goes only to suppliers in the chosen country", async ({ page }) => {
  const db = service();
  const inserted = await db
    .from("suppliers")
    .insert([
      { name: company("china maker"), country: "China", city: "Taian", email: `cn-${RUN}@example.com`, contact_person: "Mr. Allen" },
      { name: company("india maker"), country: "India", city: "Ahmedabad", email: `in-${RUN}@example.com`, contact_person: "" },
    ])
    .select("id, name");
  expect(inserted.error).toBeNull();
  const china = inserted.data!.find((row) => row.name === company("china maker"))!;

  await page.goto("/admin/campaigns/new");
  await page.getByLabel("Campaign name").fill(company("sourcing"));
  await page.getByLabel("Send to").selectOption({ label: "Suppliers" });
  await page.getByLabel("Supplier country (supplier campaigns)").selectOption({ label: "China" });
  await page.getByRole("button", { name: "Save campaign" }).click();
  await expect(page.getByRole("heading", { level: 1, name: company("sourcing") })).toBeVisible();
  await expect(page.getByText("Suppliers · China")).toBeVisible();

  await page.getByText(/Show the (\d+ suppliers|supplier) who will get it/).click();
  await expect(page.getByRole("link", { name: company("china maker") })).toHaveAttribute("href", `/admin/suppliers/${china.id}`);
  await expect(page.getByRole("link", { name: company("india maker") })).toHaveCount(0);

  await page.getByRole("link", { name: "Send campaign" }).click();
  await page.getByRole("link", { name: /Personal letter/ }).click();
  await page.getByLabel("Preview as").selectOption({ label: company("china maker") });
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page.frameLocator(`iframe[title^="Preview of Personal letter"]`).getByText("Hi Allen,")).toBeVisible();

  await page.getByRole("button", { name: /^Send to \d+ suppliers?$/ }).click();
  await page.getByRole("button", { name: "Yes, send now" }).click();
  await expect(page.getByRole("status").filter({ hasText: /Sent to \d+ suppliers?/ })).toBeVisible();

  const recipients = await db.from("email_campaign_recipients").select("supplier_id, buyer_id, status").eq("supplier_id", china.id);
  expect(recipients.data).toEqual([{ supplier_id: china.id, buyer_id: null, status: "sent" }]);
});

test("the suppliers list filters by country and city", async ({ page }) => {
  const db = service();
  const inserted = await db.from("suppliers").insert([
    { name: company("taian"), country: "China", city: "Taian" },
    { name: company("jinan"), country: "China", city: "Jinan" },
    { name: company("ahmedabad"), country: "India", city: "Ahmedabad" },
  ]);
  expect(inserted.error).toBeNull();

  await page.goto(`/admin/suppliers?q=${encodeURIComponent(RUN)}`);
  await (await openFilter(page, "Country")).getByRole("link", { name: "China" }).click();
  await expect(page.getByRole("link", { name: company("taian") })).toBeVisible();
  await expect(page.getByRole("link", { name: company("ahmedabad") })).toHaveCount(0);

  await page.getByLabel("City").selectOption("Taian");
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page.getByRole("link", { name: company("taian") })).toBeVisible();
  await expect(page.getByRole("link", { name: company("jinan") })).toHaveCount(0);
  await expectNoHorizontalScroll(page);
});

test("templates can be created with a live preview, and must keep an unsubscribe link", async ({ page }) => {
  await page.goto("/admin/campaigns/templates/new");
  await page.getByLabel("Template name").fill(`E2E template ${RUN}`);
  await page.getByLabel("Subject line").fill("Hello {{company}}");
  await expect(page.getByText("Example: Hello Shree Infra Projects")).toBeVisible();
  await page.getByLabel("Email HTML").fill("<p>Hi {{first_name}}</p>");
  await expect(page.frameLocator('iframe[title="Email template preview"]').getByText("Hi Rahul")).toBeVisible();

  await page.getByRole("button", { name: "Save template" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "unsubscribe" })).toBeVisible();

  await page.getByLabel("Email HTML").fill('<p>Hi {{first_name}}</p><a href="{{unsubscribe_url}}">Unsubscribe</a>');
  await page.getByRole("button", { name: "Save template" }).click();
  await expect(page.getByRole("heading", { level: 1, name: `E2E template ${RUN}` })).toBeVisible();
  await service().from("email_templates").delete().eq("name", `E2E template ${RUN}`);
});

test("a template is sent to one buyer from the buyer's page", async ({ page }) => {
  const db = service();
  const inserted = await db
    .from("wholesale_buyers")
    .insert({ company: company("single"), country: "AE", email: `single-${RUN}@example.com`, contact_person: "Sara Ali" })
    .select("id")
    .single();
  expect(inserted.error).toBeNull();
  const id = inserted.data!.id as string;

  await page.goto(`/admin/buyers/${id}`);
  await page.getByRole("link", { name: "Send an email" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Send an email" })).toBeVisible();
  await page.getByRole("link", { name: /Personal letter/ }).click();
  await expect(page.frameLocator(`iframe[title^="Preview of Personal letter"]`).getByText("Hi Sara,")).toBeVisible();
  await expectNoHorizontalScroll(page);

  await page.getByRole("button", { name: `Send to single-${RUN}@example.com` }).click();
  await page.getByRole("button", { name: "Yes, send now" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Email sent" })).toBeVisible();

  const buyer = await db.from("wholesale_buyers").select("status, email_status").eq("id", id).single();
  expect(buyer.data).toEqual({ status: "not_contacted", email_status: "sent" });
  const notes = await db.from("wholesale_buyer_logs").select("body").eq("buyer_id", id).eq("kind", "email");
  expect(notes.data?.[0]?.body).toContain('Template "Personal letter"');

  // One email a day: a second send to the same buyer is refused.
  await page.goto(`/admin/buyers/${id}`);
  await page.getByRole("link", { name: "Send an email" }).click();
  await page.getByRole("link", { name: /Personal letter/ }).click();
  await page.getByRole("button", { name: `Send to single-${RUN}@example.com` }).click();
  await page.getByRole("button", { name: "Yes, send now" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "already had an email from us in the last 24 hours" })).toBeVisible();
  const after = await db.from("wholesale_buyer_logs").select("body").eq("buyer_id", id);
  expect(after.data).toHaveLength(notes.data!.length);
});

test("a template can go to one person at a buyer, greeted by their name", async ({ page }) => {
  const db = service();
  const inserted = await db
    .from("wholesale_buyers")
    .insert({ company: company("person"), country: "IN", email: `office-${RUN}@example.com` })
    .select("id")
    .single();
  expect(inserted.error).toBeNull();
  const id = inserted.data!.id as string;
  const ravi = { buyer_id: id, title: "Mr.", name: "Ravi Shah", position: "Purchase Manager", email: `ravi-${RUN}@example.com` };
  expect((await db.from("people").insert(ravi)).error).toBeNull();
  expect((await db.from("people").insert({ buyer_id: id, name: "No Email Person" })).error).toBeNull();

  await page.goto(`/admin/buyers/${id}/email`);
  await expect(page.getByRole("link", { name: /Company email/ })).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("link", { name: /No Email Person/ })).toHaveCount(0);
  await page.getByRole("link", { name: /Mr\. Ravi Shah, Purchase Manager/ }).click();
  await expect(page).toHaveURL(/\?to=/);
  await page.getByRole("link", { name: /Personal letter/ }).click();
  await expect(page).toHaveURL(/template=.*&to=/);
  await expect(page.getByRole("link", { name: /Mr\. Ravi Shah/ })).toHaveAttribute("aria-current", "true");
  await expect(page.frameLocator(`iframe[title^="Preview of Personal letter"]`).getByText("Hi Ravi,")).toBeVisible();
  await expectNoHorizontalScroll(page);

  await page.getByRole("button", { name: `Send to ravi-${RUN}@example.com` }).click();
  await page.getByRole("button", { name: "Yes, send now" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Email sent" })).toBeVisible();
  const notes = await db.from("wholesale_buyer_logs").select("body, status").eq("buyer_id", id);
  expect(notes.data?.[0]).toEqual({ body: `Template "Personal letter" to Mr. Ravi Shah (ravi-${RUN}@example.com).`, status: "sent" });
});

test("a template and a written email go to one person with others at the company in CC", async ({ page }) => {
  const db = service();
  const inserted = await db
    .from("wholesale_buyers")
    .insert({ company: company("cc"), country: "IN", email: `office-cc-${RUN}@example.com` })
    .select("id")
    .single();
  expect(inserted.error).toBeNull();
  const id = inserted.data!.id as string;
  const people = await db
    .from("people")
    .insert([
      { buyer_id: id, title: "Mr.", name: "Ravi Shah", position: "Purchase Manager", email: `ravi-cc-${RUN}@example.com` },
      { buyer_id: id, title: "Ms.", name: "Zara Khan", position: "Accounts", email: `zara-cc-${RUN}@example.com` },
    ])
    .select("id");
  expect(people.error).toBeNull();

  // Ravi gets it, greeted by name; the company email and Zara get a copy.
  await page.goto(`/admin/buyers/${id}/email`);
  await page.getByRole("link", { name: /Mr\. Ravi Shah, Purchase Manager/ }).click();
  await expect(page.getByRole("link", { name: /Mr\. Ravi Shah/ })).toHaveAttribute("aria-current", "true");
  await page.getByRole("link", { name: /Personal letter/ }).click();
  await expect(page.getByRole("heading", { name: "3. Check the preview" })).toBeVisible();
  const choices = page.getByRole("checkbox");
  await expect(choices).toHaveCount(2);
  await page.getByRole("checkbox", { name: /Company email/ }).click();
  await expect(page.getByRole("checkbox", { name: /Company email/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("checkbox", { name: /Zara Khan/ })).toHaveAttribute("aria-checked", "false");
  await page.getByRole("checkbox", { name: /Zara Khan/ }).click();
  await expect(page.getByRole("checkbox", { name: /Zara Khan/ })).toHaveAttribute("aria-checked", "true");
  await expect(page).toHaveURL(/cc=company%2C|cc=company,/);
  await expect(page.getByText(`office-cc-${RUN}@example.com, zara-cc-${RUN}@example.com`)).toBeVisible();
  await expectNoHorizontalScroll(page);

  await page.getByRole("button", { name: `Send to ravi-cc-${RUN}@example.com + 2 in CC` }).click();
  await expect(page.getByText(`with a copy (CC) to office-cc-${RUN}@example.com, zara-cc-${RUN}@example.com`)).toBeVisible();
  await page.getByRole("button", { name: "Yes, send now" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Email sent" })).toBeVisible();
  let notes = await db.from("wholesale_buyer_logs").select("body").eq("buyer_id", id);
  expect(notes.data?.[0]?.body).toMatch(
    new RegExp(`to Mr\\. Ravi Shah \\(ravi-cc-${RUN}@example\\.com\\), copy \\(CC\\) to office-cc-${RUN}@example\\.com, Ms\\. Zara Khan \\(zara-cc-${RUN}@example\\.com\\)\\.$`),
  );

  // A written email keeps the CC choice while the message is typed.
  await page.goto(`/admin/buyers/${id}/email?template=own`);
  await page.getByLabel("Subject").fill("Sample rolls");
  await page.getByRole("checkbox", { name: /Zara Khan/ }).click();
  await expect(page.getByRole("checkbox", { name: /Zara Khan/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByLabel("Subject")).toHaveValue("Sample rolls");
  await page.getByRole("button", { name: `Send to office-cc-${RUN}@example.com + 1 in CC` }).click();
  await page.getByRole("button", { name: "Yes, send now" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Email sent" })).toBeVisible();
  notes = await db.from("wholesale_buyer_logs").select("body").eq("buyer_id", id).like("body", '"Sample rolls"%');
  expect(notes.data?.[0]?.body).toBe(`"Sample rolls" to office-cc-${RUN}@example.com, copy (CC) to Ms. Zara Khan (zara-cc-${RUN}@example.com).`);
});

test("a template goes to a buyer with an uploaded file and a quotation PDF attached", async ({ page }) => {
  const db = service();
  const inserted = await db
    .from("wholesale_buyers")
    .insert({ company: company("attach"), country: "IN", email: `attach-${RUN}@example.com`, contact_person: "Neha Rao" })
    .select("id")
    .single();
  expect(inserted.error).toBeNull();
  const id = inserted.data!.id as string;
  const quote = await db
    .from("sales_quotations")
    .insert({ company: company("attach"), buyer_id: id, payment_terms: "100% advance" })
    .select("id, quote_number")
    .single();
  expect(quote.error).toBeNull();
  const items = await db
    .from("sales_quotation_items")
    .insert({ quotation_id: quote.data!.id, product_name: "PP biaxial geogrid", quantity_sqm: 5000, price_per_sqm: 40 });
  expect(items.error).toBeNull();

  // ?quotation= starts a written email to the buyer with the quotation attached.
  await page.goto(`/admin/buyers/${id}/email?quotation=${quote.data!.id}`);
  await expect(page.getByLabel("Subject")).toHaveValue(`Quotation ${quote.data!.quote_number} from TerraTechBharat`);
  await expect(page.getByRole("list", { name: "Attached" })).toContainText(quote.data!.quote_number);
  await expectNoHorizontalScroll(page);

  // A template with a file from the phone and the quotation.
  await page.getByRole("link", { name: /Personal letter/ }).click();
  await expect(page.getByRole("heading", { name: "4. Attach and send" })).toBeVisible();
  await page.getByLabel("Attach files").setInputFiles({ name: "site photo.png", mimeType: "image/png", buffer: Buffer.from("89504e470d0a1a0a", "hex") });
  const attached = page.getByRole("list", { name: "Attached" });
  await expect(attached).toContainText("site photo.png");
  await expect(attached).toContainText(quote.data!.quote_number);
  await page.getByRole("button", { name: `Send to attach-${RUN}@example.com` }).click();
  await expect(page.getByText("with 2 attachments")).toBeVisible();
  await page.getByRole("button", { name: "Yes, send now" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Email sent" })).toBeVisible();

  const notes = await db.from("wholesale_buyer_logs").select("body").eq("buyer_id", id);
  const note = notes.data?.[0]?.body ?? "";
  expect(note).toContain('Template "Personal letter"');
  expect(note).toContain("site photo.png");
  expect(note).toContain(quote.data!.quote_number);
  // The uploaded file is removed from storage once the email has gone.
  const left = await db.storage.from("purchase-documents").list(`email-attachments/${new Date().toISOString().slice(0, 7)}`, { search: "site-photo" });
  expect(left.data ?? []).toHaveLength(0);

  // A written email with the quotation goes too: it is personal, so the one-a-day limit does not hold it back.
  await page.goto(`/admin/buyers/${id}/email?quotation=${quote.data!.id}`);
  await expect(page.getByLabel("Message")).toHaveValue(/Dear Neha Rao,/);
  await page.getByRole("button", { name: `Send to attach-${RUN}@example.com` }).click();
  await page.getByRole("button", { name: "Yes, send now" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Email sent" })).toBeVisible();
  const after = await db.from("wholesale_buyer_logs").select("body").eq("buyer_id", id).order("created_at", { ascending: false });
  expect(after.data?.[0]?.body).toContain(`"Quotation ${quote.data!.quote_number} from TerraTechBharat" to attach-${RUN}@example.com. Attached:`);
  await db.from("sales_quotations").delete().eq("id", quote.data!.id);
});
