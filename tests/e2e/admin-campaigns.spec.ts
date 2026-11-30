import { expect, test } from "@playwright/test";
import { E2E_ADMIN_EMAIL } from "../../scripts/lib/e2e-users";
import { signInWithCookie } from "../support/admin-session";
import { expectNoHorizontalScroll, service, withTimeout } from "../support/admin-e2e";

// Email campaigns (/admin/campaigns), as the signed-in admin: create a campaign for India buyers,
// choose a template, preview it for a buyer, send it (the e2e build has no Resend key and
// ALLOW_DEV_FALLBACKS, so emails are logged, not sent), and see the buyer move to Contacted. Then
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
  await page.getByLabel("Country").selectOption({ label: "India" });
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

  const buyer = await db.from("wholesale_buyers").select("status").eq("id", emailed.id).single();
  expect(buyer.data?.status).toBe("contacted");
  const notes = await db.from("wholesale_buyer_notes").select("body").eq("buyer_id", emailed.id);
  expect(notes.data?.[0]?.body).toContain(company("intro"));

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
  await page.getByRole("link", { name: "Send a template email" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Send a template email" })).toBeVisible();
  await page.getByRole("link", { name: /Personal letter/ }).click();
  await expect(page.frameLocator(`iframe[title^="Preview of Personal letter"]`).getByText("Hi Sara,")).toBeVisible();
  await expectNoHorizontalScroll(page);

  await page.getByRole("button", { name: `Send to single-${RUN}@example.com` }).click();
  await page.getByRole("button", { name: "Yes, send now" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Email sent" })).toBeVisible();

  const buyer = await db.from("wholesale_buyers").select("status").eq("id", id).single();
  expect(buyer.data?.status).toBe("contacted");
  const notes = await db.from("wholesale_buyer_notes").select("body").eq("buyer_id", id);
  expect(notes.data?.[0]?.body).toContain('Emailed template "Personal letter"');

  // One email a day: a second send to the same buyer is refused.
  await page.goto(`/admin/buyers/${id}`);
  await page.getByRole("link", { name: "Send a template email" }).click();
  await page.getByRole("link", { name: /Personal letter/ }).click();
  await page.getByRole("button", { name: `Send to single-${RUN}@example.com` }).click();
  await page.getByRole("button", { name: "Yes, send now" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "already had an email from us in the last 24 hours" })).toBeVisible();
  const after = await db.from("wholesale_buyer_notes").select("body").eq("buyer_id", id);
  expect(after.data).toHaveLength(notes.data!.length);
});
