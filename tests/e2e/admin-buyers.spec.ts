import { expect, test, type Page } from "@playwright/test";
import { E2E_ADMIN_EMAIL } from "../../scripts/lib/e2e-users";
import { BASE_URL, signInWithCookie } from "../support/admin-session";
import { openFilter } from "../support/filters";
import { expectNoHorizontalScroll, rowLink, rowOf, saveForm, service, withTimeout } from "../support/admin-e2e";

// The wholesale buyers list (/admin/buyers), as the signed-in admin (admin@e2e.test): create a buyer,
// log updates that move its status, edit it, delete a note and the buyer. Every buyer a test makes
// has this run's tag in its name, and the afterEach deletes them with the service role, so a failed
// test leaves nothing behind for the next run.

const RUN = Date.now().toString(36);
const company = (tag: string) => `E2E ${tag} ${RUN}`;

test.beforeEach(async ({ context }) => {
  await signInWithCookie(context, E2E_ADMIN_EMAIL);
});

test.afterEach(async () => {
  await withTimeout(
    (async () => {
      await service().from("wholesale_buyers").delete().like("company", `E2E % ${RUN}`);
    })(),
    10_000,
    "buyer cleanup",
  );
});

async function createBuyer(page: Page, name: string, country: "India" | "United Arab Emirates (UAE)") {
  await page.goto("/admin/buyers/new");
  await page.getByLabel("Company").fill(name);
  await page.getByLabel("Country").selectOption({ label: country });
  await page.getByLabel("Priority").selectOption({ label: "High" });
  await page.getByLabel("Mobile", { exact: true }).fill("+971 50 123 4567");
  await page.getByLabel("Email").fill("buyer@example.com");
  await saveForm(page);
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

test("a visitor without a session is sent to the login page", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/admin/buyers");
  await expect(page).toHaveURL(/\/admin\/login/);
  await context.close();
});

test("a new buyer gets notes that move its status, can be edited, and is deleted with its notes", async ({ page }) => {
  const name = company("lifecycle");
  await createBuyer(page, name, "United Arab Emirates (UAE)");

  await expect(page.getByRole("main").locator("span", { hasText: /^Not contacted$/ }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "WhatsApp", exact: true })).toHaveAttribute("href", "https://wa.me/971501234567");
  await expect(page.getByRole("link", { name: "Email", exact: true })).toHaveAttribute("href", "mailto:buyer@example.com");

  // An empty update is refused.
  const log = page.getByRole("region", { name: "Company log" });
  await log.getByRole("button", { name: "Add to company log" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Write a note or choose a new status" })).toBeVisible();

  // A note that moves the buyer on.
  await log.getByLabel("Company status").selectOption({ label: "In discussion" });
  await log.getByLabel("Note").fill("Spoke to the purchase manager.\nSending samples.");
  await log.getByRole("button", { name: "Add to company log" }).click();
  const notes = log.getByRole("list");
  await expect(notes.getByText("Spoke to the purchase manager.")).toBeVisible();
  await expect(notes.getByText("Status set to")).toBeVisible();
  await expect(log.getByLabel("Note")).toHaveValue("");
  await expect(log.getByLabel("Company status")).toHaveValue("in_discussion");

  // A plain note.
  await log.getByLabel("Note").fill("Samples dispatched");
  await log.getByRole("button", { name: "Add to company log" }).click();
  await expect(notes.getByText("Samples dispatched")).toBeVisible();
  await expect(notes.getByRole("listitem")).toHaveCount(2);

  // The list shows the new status and filters by it.
  await page.goto("/admin/buyers?status=in_discussion");
  await expect(rowOf(page, name)).toContainText("In discussion");
  await page.goto("/admin/buyers?status=onboarded");
  await expect(rowLink(page, name)).toHaveCount(0);
  await page.goto(`/admin/buyers?q=${encodeURIComponent(`lifecycle ${RUN}`)}`);
  await expect(rowLink(page, name)).toBeVisible();

  // Edit the details.
  await rowLink(page, name).click();
  const details = page.getByRole("region", { name: "Details" });
  await details.getByLabel("Type", { exact: true }).selectOption({ label: "Contractor" });
  await details.getByLabel("Description").fill("EPC contractor");
  await saveForm(page);
  await expect(details.locator('[role="status"]')).toHaveText("Saved.");
  await page.reload();
  await expect(details.getByLabel("Description")).toHaveValue("EPC contractor");
  await expect(details.getByLabel("Type", { exact: true }).locator("option:checked")).toHaveText("Contractor");
  const buyerUrl = page.url();

  // The list filters by type.
  await page.goto(`/admin/buyers?q=${encodeURIComponent(`lifecycle ${RUN}`)}`);
  await (await openFilter(page, "Type")).getByRole("link", { name: "Contractor", exact: true }).click();
  await expect(rowOf(page, name)).toContainText("Contractor");
  await (await openFilter(page, "Type")).getByRole("link", { name: "Trader", exact: true }).click();
  await expect(rowLink(page, name)).toHaveCount(0);
  await page.goto(buyerUrl);

  // Delete the first note, then the buyer.
  await notes.getByRole("button", { name: "Delete note" }).first().click();
  await notes.getByRole("button", { name: "Yes, delete" }).click();
  await expect(notes.getByRole("listitem")).toHaveCount(1);

  await page.getByRole("button", { name: "Delete buyer" }).click();
  await page.getByRole("button", { name: "Yes, delete" }).click();
  await expect(page).toHaveURL(`${BASE_URL}/admin/buyers`);
  await expect(rowLink(page, name)).toHaveCount(0);
});

test("a note can be edited, and calls go in the Call log without changing the company status", async ({ page }) => {
  const name = company("edit-note");
  await createBuyer(page, name, "United Arab Emirates (UAE)");
  const buyerUrl = page.url();

  const log = page.getByRole("region", { name: "Company log" });
  await log.getByLabel("Note").fill("Got the number from a dealer");
  await log.getByRole("button", { name: "Add to company log" }).click();
  const notes = log.getByRole("list");
  await expect(notes.getByText("Got the number from a dealer")).toBeVisible();

  // Edit, then Cancel changes nothing.
  await notes.getByRole("button", { name: "Edit note" }).click();
  await notes.getByLabel("Note").fill("Should not be saved");
  await notes.getByRole("button", { name: "Cancel" }).click();
  await expect(notes.getByText("Got the number from a dealer")).toBeVisible();

  // Fix the text.
  await notes.getByRole("button", { name: "Edit note" }).click();
  await expect(notes.getByLabel("Note")).toHaveValue("Got the number from a dealer");
  await notes.getByLabel("Note").fill("Number from the Sharjah dealer");
  await notes.getByRole("button", { name: "Save note" }).click();
  await expect(notes.getByText("Number from the Sharjah dealer")).toBeVisible();
  await expect(notes.getByRole("button", { name: "Save note" })).toHaveCount(0);

  // Log a call: it goes in the Call log, with its own status, and a call-back date.
  await page.getByRole("link", { name: "Log a call" }).click();
  const calls = page.getByRole("region", { name: "Call log" });
  await calls.getByRole("button", { name: "Add to call log" }).click();
  await expect(calls.getByRole("alert").filter({ hasText: "Choose what happened" })).toBeVisible();
  await calls.getByText("WhatsApp", { exact: true }).click();
  await calls.getByText("Call back", { exact: true }).click();
  await calls.getByLabel("Note").fill("Busy on site, call after 4 pm");
  await calls.getByLabel("Call back on (optional)").fill("2030-01-15");
  await calls.getByRole("button", { name: "Add to call log" }).click();
  const entries = calls.getByRole("list");
  await expect(entries.getByText("Busy on site, call after 4 pm")).toBeVisible();
  const cards = page.getByRole("navigation", { name: "Buyer logs" });
  await expect(cards.getByRole("link", { name: /Calls/ })).toContainText("Call back");
  await expect(cards.getByRole("link", { name: /Calls/ })).toContainText("15 January 2030");
  await expect(cards.getByRole("link", { name: /Company/ })).toContainText("Not contacted");

  // A second call takes over the call status; deleting it brings the first back.
  await calls.getByText("No answer", { exact: true }).click();
  await calls.getByRole("button", { name: "Add to call log" }).click();
  await expect(entries.getByRole("listitem")).toHaveCount(2);
  await expect(cards.getByRole("link", { name: /Calls/ })).toContainText("No answer");

  // The list shows the call status and filters by it.
  await page.goto(`/admin/buyers?call_log=no_answer&q=${encodeURIComponent(`edit-note ${RUN}`)}`);
  await expect(rowOf(page, name)).toContainText("Call: No answer");
  await expect(rowOf(page, name)).toContainText("Not contacted");
  await page.goto(`/admin/buyers?call_log=answered&q=${encodeURIComponent(`edit-note ${RUN}`)}`);
  await expect(rowLink(page, name)).toHaveCount(0);

  await page.goto(`${buyerUrl}?tab=calls`);
  await entries.getByRole("button", { name: "Delete entry" }).first().click();
  await entries.getByRole("button", { name: "Yes, delete" }).click();
  await expect(entries.getByRole("listitem")).toHaveCount(1);
  await expect(cards.getByRole("link", { name: /Calls/ })).toContainText("Call back");

  // An email by hand goes in the Email log.
  await cards.getByRole("link", { name: /Emails/ }).click();
  const emails = page.getByRole("region", { name: "Email log" });
  await emails.getByText("Replied", { exact: true }).click();
  await emails.getByRole("button", { name: "Add to email log" }).click();
  await expect(cards.getByRole("link", { name: /Emails/ })).toContainText("Replied");

  await page.getByRole("button", { name: "Delete buyer" }).click();
  await page.getByRole("button", { name: "Yes, delete" }).click();
  await expect(page).toHaveURL(`${BASE_URL}/admin/buyers`);
});

test("a buyer needs a company and a country", async ({ page }) => {
  await page.goto("/admin/buyers/new");
  await saveForm(page);
  await expect(page.getByRole("alert").filter({ hasText: "Enter the company name" })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "Choose a country" })).toBeVisible();
});

test("the buyer list and page do not scroll sideways on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  const name = company("phone");
  await createBuyer(page, name, "India");
  await expectNoHorizontalScroll(page);
  await page.goto("/admin/buyers?country=all");
  await expect(rowLink(page, name)).toBeVisible();
  await expectNoHorizontalScroll(page);
});

test("the list searches as you type and filters by a city of the chosen country", async ({ page }) => {
  const jaipur = company("jaipur");
  const dubai = company("dubai");
  const { error } = await service()
    .from("wholesale_buyers")
    .insert([
      { company: jaipur, country: "IN", city: `Jaipur ${RUN}`, state: "Rajasthan", location: "" },
      { company: dubai, country: "AE", city: `Dubai ${RUN}`, state: "Dubai", location: "Deira" },
    ]);
  expect(error).toBeNull();

  // The list opens on the UAE.
  await page.goto("/admin/buyers");
  await expect(page.getByRole("button", { name: "Country: UAE", exact: true })).toBeVisible();

  // Typing is enough: there is no Search button to press. A buyer elsewhere is one tap away.
  await expect(page.getByRole("button", { name: "Search" })).toHaveCount(0);
  await page.getByLabel("Search by company").pressSequentially(`jaipur ${RUN}`);
  await expect(page).toHaveURL(new RegExp(`country=AE&q=jaipur(\\+|%20)${RUN}`));
  await expect(page.getByText("No buyers match these filters.")).toBeVisible();
  await expect(page.getByLabel("Search by company")).toBeFocused();
  await page.getByRole("link", { name: "Look in all countries" }).click();
  await expect(rowLink(page, jaipur)).toBeVisible();
  await expect(rowLink(page, dubai)).toHaveCount(0);

  // Clear filters shows every country, and stays there.
  await page.getByRole("link", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(/\/admin\/buyers\?country=all$/);
  await expect(page.getByRole("button", { name: "Country: All", exact: true })).toBeVisible();

  // The City filter offers only the chosen country's cities.
  await page.goto("/admin/buyers?country=IN");
  const city = page.getByLabel("City");
  await expect(city.locator("option", { hasText: `Jaipur ${RUN}` })).toHaveCount(1);
  await expect(city.locator("option", { hasText: `Dubai ${RUN}` })).toHaveCount(0);
  await city.selectOption({ label: `Jaipur ${RUN}` });
  await expect(page).toHaveURL(/country=IN&city=Jaipur/);
  await expect(rowLink(page, jaipur)).toBeVisible();
  await expect(rowOf(page, jaipur)).toContainText(`Jaipur ${RUN}, Rajasthan, India`);

  // Ticking another country adds it (buyers in either show) and clears the city.
  const countries = await openFilter(page, "Country");
  await countries.getByRole("link", { name: "UAE", exact: true }).click();
  await expect(page).toHaveURL(/country=IN%2CAE$/);
  await expect(page.getByLabel("City")).toHaveValue("");
  await expect(rowOf(page, dubai)).toContainText(`Deira, Dubai ${RUN}, Dubai`);
  await expect(rowLink(page, jaipur)).toBeVisible();
  await expect(page.getByRole("button", { name: "Country: India, UAE", exact: true })).toBeVisible();

  // Unticking India leaves only the UAE.
  await countries.getByRole("link", { name: "India", exact: true }).click();
  await expect(page).toHaveURL(/country=AE$/);
  await expect(rowLink(page, jaipur)).toHaveCount(0);

  // All Africa ticks every African country at once.
  await countries.getByRole("link", { name: "All Africa", exact: true }).click();
  await expect(page).toHaveURL(/country=AE%2CAF$/);
  await expect(countries.getByRole("link", { name: "Kenya", exact: true })).toHaveAttribute("aria-current", "true");
  await expect(countries.getByRole("link", { name: "Cameroon", exact: true })).toHaveAttribute("aria-current", "true");
  await expect(countries.getByRole("link", { name: "India", exact: true })).not.toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("button", { name: "Country: UAE, All Africa", exact: true })).toBeVisible();
});

test("the list shows which campaigns a buyer was sent and filters by them", async ({ page }) => {
  const db = service();
  const got = company("got intro");
  const never = company("never emailed");
  const buyers = await db
    .from("wholesale_buyers")
    .insert([
      { company: got, country: "NG", city: "Abuja", state: "FCT", email: "got@example.com" },
      { company: never, country: "NG", city: "Lagos", state: "Lagos", email: "never@example.com" },
    ])
    .select("id, company");
  expect(buyers.error).toBeNull();
  const gotId = buyers.data!.find((row) => row.company === got)!.id;

  const campaignName = `E2E intro ${RUN}`;
  const campaign = await db
    .from("email_campaigns")
    .insert({ name: campaignName, buyer_statuses: ["not_contacted"], status: "sent", last_sent_at: new Date().toISOString() })
    .select("id")
    .single();
  expect(campaign.error).toBeNull();
  try {
    const recipient = await db
      .from("email_campaign_recipients")
      .insert({ campaign_id: campaign.data!.id, buyer_id: gotId, email: "got@example.com", company: got, status: "sent", sent_at: new Date().toISOString() });
    expect(recipient.error).toBeNull();

    await page.goto("/admin/buyers?country=NG");
    await expect(rowOf(page, got)).toContainText("Campaign: Sent");
    await expect(rowOf(page, never)).not.toContainText("Campaign:");

    await (await openFilter(page, "Campaign")).getByRole("link", { name: `Got ${campaignName}` }).click();
    await expect(page).toHaveURL(new RegExp(`campaign=${campaign.data!.id}`));
    await expect(rowLink(page, got)).toBeVisible();
    await expect(rowLink(page, never)).toHaveCount(0);

    await (await openFilter(page, "Campaign")).getByRole("link", { name: "No campaign yet" }).click();
    await expect(rowLink(page, never)).toBeVisible();
    await expect(rowLink(page, got)).toHaveCount(0);
    await expectNoHorizontalScroll(page);

    await rowLink(page, never).click();
    await page.getByRole("navigation", { name: "Buyer logs" }).getByRole("link", { name: /Campaigns/ }).click();
    await expect(page.getByRole("region", { name: "Campaign log" })).toContainText("No campaign emails sent yet.");
    await page.goto(`/admin/buyers/${gotId}?tab=campaigns`);
    const campaignLog = page.getByRole("region", { name: "Campaign log" });
    await expect(campaignLog.getByRole("link", { name: campaignName })).toBeVisible();

    // "They replied" marks it in the Campaign log; the list filters by it.
    await campaignLog.getByRole("button", { name: "They replied" }).click();
    await expect(campaignLog.getByRole("button", { name: "Undo replied" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Buyer logs" }).getByRole("link", { name: /Campaigns/ })).toContainText("Replied");
    await page.goto("/admin/buyers?country=NG&campaign_log=replied");
    await expect(rowLink(page, got)).toBeVisible();
    await expect(rowLink(page, never)).toHaveCount(0);
  } finally {
    await db.from("email_campaigns").delete().eq("id", campaign.data!.id);
  }
});

test("the Contact filter lists only buyers with the chosen contact details", async ({ page }) => {
  const withEmail = company("contact-email");
  const withMobile = company("contact-mobile");
  const without = company("contact-none");
  const withBoth = company("contact-both");
  // One insert per row: a bulk insert sends NULL for keys a row leaves out.
  const rows: Record<string, string>[] = [
    { company: withEmail, country: "IN", email: "a@example.com" },
    { company: withMobile, country: "IN", mobile: "+91 98765 43210", website: "example.com" },
    { company: without, country: "IN", website: "example.org" },
    { company: withBoth, country: "IN", email: "b@example.com", phone: "+91 79 0000 0000" },
  ];
  for (const row of rows) {
    const inserted = await service().from("wholesale_buyers").insert(row);
    expect(inserted.error).toBeNull();
  }

  await page.goto(`/admin/buyers?q=${encodeURIComponent("E2E contact")}`);
  await expect(page.getByRole("link", { name: without, exact: true })).toBeVisible();

  await (await openFilter(page, "Contact")).getByRole("link", { name: "Has email or phone" }).click();
  await expect(page).toHaveURL(/has=contact$/);
  await expect(page.getByRole("link", { name: withEmail, exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: withMobile, exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: without, exact: true })).toHaveCount(0);

  // Tapping a picked pill switches it off; "No email or phone" finds the buyers to research.
  await (await openFilter(page, "Contact")).getByRole("link", { name: "Has email or phone" }).click();
  await expect(page).not.toHaveURL(/has=/);
  await (await openFilter(page, "Contact")).getByRole("link", { name: "No email or phone" }).click();
  await expect(page).toHaveURL(/has=no-contact$/);
  await expect(page.getByRole("link", { name: without, exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: withEmail, exact: true })).toHaveCount(0);
  await (await openFilter(page, "Contact")).getByRole("link", { name: "No email or phone" }).click();
  await expect(page).not.toHaveURL(/has=/);

  // Several picks match any of them: No email + No phone lists buyers missing either one.
  await (await openFilter(page, "Contact")).getByRole("link", { name: "No email", exact: true }).click();
  await expect(page).toHaveURL(/has=no-email$/);
  await (await openFilter(page, "Contact")).getByRole("link", { name: "No phone", exact: true }).click();
  await expect(page).toHaveURL(/has=no-email%2Cno-phone$/);
  await expect(page.getByRole("link", { name: without, exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: withEmail, exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: withMobile, exact: true })).toBeVisible();
  // A buyer with both an email and a phone is not missing either.
  await expect(page.getByRole("link", { name: withBoth, exact: true })).toHaveCount(0);
  await expectNoHorizontalScroll(page);
});

test("a buyer marked as a scam shows a red Scam mark, its own WhatsApp number, and can be hidden from the list", async ({ page }) => {
  const scam = company("scam-flag");
  const honest = company("scam-honest");
  await createBuyer(page, scam, "India");
  await page.getByLabel("WhatsApp").fill("+91 99999 00000");
  await page.getByLabel("Mark as scam").check();
  await page.getByLabel("Why it is a scam").fill("Lookalike email domain, wants open-account terms.");
  await saveForm(page);

  const warning = page.getByRole("alert").filter({ hasText: "Marked as a scam company" });
  await expect(warning).toBeVisible();
  await expect(warning).toContainText("Lookalike email domain");
  await expect(page.getByRole("link", { name: "WhatsApp", exact: true })).toHaveAttribute("href", "https://wa.me/919999900000");
  await expect(page.getByLabel("Mark as scam")).toBeChecked();

  const inserted = await service().from("wholesale_buyers").insert({ company: honest, country: "IN" });
  expect(inserted.error).toBeNull();

  await page.goto(`/admin/buyers?q=${encodeURIComponent("E2E scam")}`);
  await expect(rowOf(page, scam)).toContainText("Scam");
  await expect(rowOf(page, honest)).not.toContainText("Scam");

  await (await openFilter(page, "Scam")).getByRole("link", { name: "Hide scam companies" }).click();
  await expect(page).toHaveURL(/scam=hide/);
  await expect(page.getByRole("link", { name: honest, exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: scam, exact: true })).toHaveCount(0);

  await (await openFilter(page, "Scam")).getByRole("link", { name: "Only scam companies" }).click();
  await expect(page).toHaveURL(/scam=only/);
  await expect(page.getByRole("link", { name: scam, exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: honest, exact: true })).toHaveCount(0);
  await expectNoHorizontalScroll(page);
});

test("the filtered list downloads as Excel and PDF, holding only the buyers shown", async ({ page }) => {
  const name = company("export");
  await createBuyer(page, name, "India");
  await page.goto(`/admin/buyers?q=${encodeURIComponent(name)}`);
  await expect(page.getByText("Download 1 buyer:")).toBeVisible();

  const [excel] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Excel", exact: true }).click()]);
  expect(excel.suggestedFilename()).toMatch(/^terratech-buyers-\d{4}-\d{2}-\d{2}\.xlsx$/);
  const response = await page.request.get(`/admin/buyers/export?q=${encodeURIComponent(name)}&format=xlsx`);
  expect(response.headers()["content-type"]).toContain("spreadsheetml");
  const bytes = await response.body();
  expect(bytes.subarray(0, 2).toString()).toBe("PK");

  const [pdf] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "PDF", exact: true }).click()]);
  expect(pdf.suggestedFilename()).toMatch(/^terratech-buyers-\d{4}-\d{2}-\d{2}\.pdf$/);
  const pdfResponse = await page.request.get(`/admin/buyers/export?q=${encodeURIComponent(name)}&format=pdf`);
  expect((await pdfResponse.body()).subarray(0, 5).toString()).toBe("%PDF-");

  expect((await page.request.get("/admin/buyers/export?format=csv")).status()).toBe(400);
});

test("a visitor without a session cannot download the buyers list", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/admin/buyers/export?format=xlsx").catch(() => undefined);
  await expect(page).toHaveURL(/\/admin\/login/);
  await context.close();
});

test("buyer types can be added, renamed and deleted, and the buyer form offers them", async ({ page }) => {
  const typeName = `E2E type ${RUN}`;
  try {
    await page.goto("/admin/buyer-types");
    await expect(page.getByRole("heading", { level: 1, name: "Buyer types" })).toBeVisible();
    await expect(page.getByText("Trader", { exact: true })).toBeVisible();
    await expect(page.getByText("Contractor", { exact: true })).toBeVisible();

    const add = page.getByRole("region", { name: "Add a type" });
    await add.getByLabel("Name").fill(typeName);
    await add.getByLabel("Order in the list").fill("90");
    await add.getByRole("button", { name: "Add type" }).click();
    const item = page.getByRole("listitem").filter({ hasText: typeName });
    await expect(item).toBeVisible();

    // The same name again, in capitals, is refused.
    await add.getByLabel("Name").fill(typeName.toUpperCase());
    await add.getByRole("button", { name: "Add type" }).click();
    await expect(add.getByText("There is already a type with this name")).toBeVisible();

    // A new buyer can pick it.
    await page.goto("/admin/buyers/new");
    await expect(page.getByLabel("Type", { exact: true }).locator("option", { hasText: typeName })).toHaveCount(1);

    // Delete it.
    await page.goto("/admin/buyer-types");
    await item.getByRole("button", { name: "Delete type" }).click();
    await item.getByRole("button", { name: "Yes, delete" }).click();
    await expect(page.getByRole("listitem").filter({ hasText: typeName })).toHaveCount(0);
  } finally {
    await service().from("buyer_types").delete().ilike("name", `E2E type ${RUN}`);
  }
});

test("the column headings sort the list (priority high to low) and each one filters it", async ({ page }) => {
  const high = company("sort-high");
  const medium = company("sort-medium");
  const low = company("sort-low");
  const none = company("sort-none");
  const inserted = await service()
    .from("wholesale_buyers")
    .insert([
      { company: low, country: "IN", priority: "low" },
      { company: none, country: "IN", priority: null },
      { company: high, country: "AE", priority: "high" },
      { company: medium, country: "IN", priority: "medium" },
    ]);
  expect(inserted.error).toBeNull();

  const order = async () => (await page.getByRole("row").getByRole("link", { name: /^E2E sort-/ }).allTextContents()).map((name) => name.trim());

  await page.goto(`/admin/buyers?q=${encodeURIComponent("E2E sort-")}`);
  // Company A to Z by default.
  await expect.poll(order).toEqual([high, low, medium, none]);

  // Priority: high first, no priority last; tapped again, low first (no priority still last).
  await page.getByRole("link", { name: /^Priority: sort by/ }).click();
  await expect(page).toHaveURL(/sort=priority/);
  await expect.poll(order).toEqual([high, medium, low, none]);
  await expect(page.getByRole("columnheader", { name: /Priority/ })).toHaveAttribute("aria-sort", "ascending");
  await page.getByRole("link", { name: /^Priority: sort by/ }).click();
  await expect(page).toHaveURL(/dir=desc/);
  await expect.poll(order).toEqual([low, medium, high, none]);

  // The Priority heading's filter keeps the sort.
  await page.getByRole("button", { name: /^Filter priority:/ }).click();
  await page.getByRole("group", { name: "Filter by priority" }).getByRole("link", { name: "High", exact: true }).click();
  await expect(page).toHaveURL(/priority=high/);
  await expect(page).toHaveURL(/sort=priority/);
  await expect.poll(order).toEqual([high]);

  // The Country heading's filter.
  await page.goto(`/admin/buyers?q=${encodeURIComponent("E2E sort-")}`);
  await page.getByRole("button", { name: /^Filter country:/ }).click();
  await page.getByRole("group", { name: "Filter by country" }).getByRole("link", { name: "India", exact: true }).click();
  await expect(page).toHaveURL(/country=IN/);
  await expect.poll(order).toEqual([low, medium, none]);

  // The Sort menu above the list does the same on a phone, where the Priority column is hidden.
  await page.getByRole("button", { name: /^Sort:/ }).click();
  await page.getByRole("group", { name: "Sort the list" }).getByRole("link", { name: "Priority, high first" }).click();
  await expect.poll(order).toEqual([medium, low, none]);
  await expectNoHorizontalScroll(page);
});

test("the Dashboard shows, per country, how many buyers were called and how many are left", async ({ page }) => {
  // Cameroon has no other buyers in the test database, so the All Africa line counts only the buyers made here.
  const rows = [
    { company: company("calls one"), country: "CM", mobile: "+237 6 1111 1111", is_scam: false },
    { company: company("calls two"), country: "CM", mobile: "+237 6 2222 2222", is_scam: false },
    { company: company("calls three"), country: "CM", mobile: "", is_scam: false },
    { company: company("calls scam"), country: "CM", mobile: "+237 6 3333 3333", is_scam: true },
  ];
  const inserted = await service().from("wholesale_buyers").insert(rows).select("id, company");
  expect(inserted.error).toBeNull();
  const answered = inserted.data!.find((row) => row.company === rows[0].company)!;
  const logged = await service().from("wholesale_buyer_logs").insert({ buyer_id: answered.id, kind: "call", status: "answered", channel: "phone", body: "Spoke to them" });
  expect(logged.error).toBeNull();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin");
  const section = page.getByRole("region", { name: "Calls by country" });
  await expect(section.getByTestId("calls-AF-called")).toHaveText("1");
  await expect(section.getByTestId("calls-AF-left")).toHaveText("2");
  await expect(section.getByTestId("calls-AF-left-number")).toHaveText("1");
  await expect(section.getByTestId("calls-AF-answered")).toHaveText("1");
  await expect(section.getByTestId("calls-AF-no_answer")).toHaveText("0");
  await expect(section.getByRole("progressbar", { name: "All Africa: 33% called" })).toBeVisible();
  await expect(section.getByTestId("calls-CM")).toHaveCount(0);
  await expectNoHorizontalScroll(page);

  // A call result box opens the buyers whose latest call had that result.
  await section.getByTestId("calls-AF").getByRole("link", { name: /Answered/ }).click();
  await expect(page).toHaveURL(/\/admin\/buyers\?country=AF&call_log=answered&scam=hide/);
  await expect(rowLink(page, rows[0].company)).toBeVisible();
  await expect(rowLink(page, rows[1].company)).toHaveCount(0);

  // "Left to call" opens the list of Africa's buyers not called yet, without the scam company.
  await page.goto("/admin");
  await page.getByRole("region", { name: "Calls by country" }).getByTestId("calls-AF").getByRole("link", { name: /left to call/ }).click();
  await expect(page).toHaveURL(/\/admin\/buyers\?country=AF&call_log=none&scam=hide/);
  await expect(rowLink(page, rows[1].company)).toBeVisible();
  await expect(rowLink(page, rows[2].company)).toBeVisible();
  await expect(rowLink(page, rows[0].company)).toHaveCount(0);
  await expect(rowLink(page, rows[3].company)).toHaveCount(0);
});
