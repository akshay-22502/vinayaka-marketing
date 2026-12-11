import { createHash } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { E2E_ADMIN_EMAIL } from "../../scripts/lib/e2e-users";
import { signInWithCookie } from "../support/admin-session";
import { expectNoHorizontalScroll, service, withTimeout } from "../support/admin-e2e";

// Quotations in the portal: the admin sends a quotation to the buyer's portal, the buyer opens it
// and its PDF, asks for changes, the admin sees the comment and sends it again, and the buyer accepts.
// A Viewer can look but not answer; drafts and other companies' quotations stay hidden.

const RUN = Date.now().toString(36);
const company = `E2E portal quotes ${RUN}`;
const otherCompany = `E2E portal quotes other ${RUN}`;
const buyerEmail = `quotes-buyer-${RUN}@example.test`;
const viewerEmail = `quotes-viewer-${RUN}@example.test`;
let buyerId: string;
let quoteId: string;
let draftId: string;
let otherId: string;

async function makeQuote(forBuyer: string, name: string, status: string): Promise<{ id: string; number: string }> {
  const quote = await service()
    .from("sales_quotations")
    .insert({ buyer_id: forBuyer, company: name, payment_terms: "30% advance, 70% before dispatch", status, currency: "INR", tax_percent: 18, valid_until: "2099-12-31", notes: "PRIVATE NOTE" })
    .select("id, quote_number")
    .single();
  if (quote.error) throw new Error(quote.error.message);
  const id = (quote.data as { id: string }).id;
  const item = await service().from("sales_quotation_items").insert({ quotation_id: id, product_name: "PP Biaxial Geogrid", grade: "BX 30/30", quantity_sqm: 12500, price_per_sqm: 45.5 });
  if (item.error) throw new Error(item.error.message);
  return { id, number: (quote.data as { quote_number: string }).quote_number };
}

async function portalPage(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/portal/login");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in code" }).click();
  await expect(page.getByLabel("Code")).toBeVisible();
  const { error } = await service().rpc("create_portal_login_code", {
    p_email: email,
    p_code_hash: createHash("sha256").update(`portal:${email}:515151`).digest("hex"),
    p_ttl_seconds: 600,
  });
  if (error) throw new Error(error.message);
  await page.getByLabel("Code").fill("515151");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Welcome" })).toBeVisible();
  return page;
}

test.beforeAll(async () => {
  await service().from("rate_limits").delete().neq("key", "");
  const made = await service().from("wholesale_buyers").insert([{ company, country: "IN" }]).select("id").single();
  if (made.error) throw new Error(made.error.message);
  buyerId = (made.data as { id: string }).id;
  const other = await service().from("wholesale_buyers").insert([{ company: otherCompany, country: "IN" }]).select("id").single();
  for (const [email, role] of [
    [buyerEmail, "buyer"],
    [viewerEmail, "viewer"],
  ] as const) {
    const user = await service().auth.admin.createUser({ email, email_confirm: true });
    if (user.error) throw new Error(user.error.message);
    const added = await service().from("portal_members").insert({ buyer_id: buyerId, email, role, user_id: user.data.user!.id });
    if (added.error) throw new Error(added.error.message);
  }
  quoteId = (await makeQuote(buyerId, company, "draft")).id;
  draftId = (await makeQuote(buyerId, company, "draft")).id;
  otherId = (await makeQuote((other.data as { id: string }).id, otherCompany, "sent")).id;
});

test.afterAll(async () => {
  await withTimeout(
    (async () => {
      await service().from("sales_quotations").delete().in("company", [company, otherCompany]);
      await service().from("wholesale_buyers").delete().in("company", [company, otherCompany]);
    })(),
    10_000,
    "cleanup",
  );
});

test("the admin sends a quotation, the buyer asks for changes, then accepts the new version", async ({ browser }) => {
  const adminContext = await browser.newContext();
  await signInWithCookie(adminContext, E2E_ADMIN_EMAIL);
  const admin = await adminContext.newPage();
  await admin.goto(`/admin/quotations/${quoteId}`);
  const portal = admin.getByRole("region", { name: "Buyer portal" });
  await expect(portal.getByText("The buyer cannot see this quotation")).toBeVisible();
  await portal.getByRole("button", { name: "Send to the buyer's portal" }).click();
  await expect(portal.getByText("Shown in the buyer's portal. 2 people were emailed a link.")).toBeVisible();

  const buyer = await portalPage(browser, buyerEmail);
  await buyer.getByRole("navigation", { name: "Portal" }).getByRole("link", { name: "Quotes" }).click();
  const list = buyer.getByRole("main").getByRole("listitem");
  await expect(list).toHaveCount(1); // not the draft, not the other company's
  await expect(list.getByText("Waiting for your answer")).toBeVisible();
  await list.getByRole("link").click();
  await expect(buyer.getByText("12,500 m²")).toBeVisible();
  await expect(buyer.getByText("INR 6,71,125.00")).toBeVisible(); // 5,68,750 + GST 18%
  await expect(buyer.getByText("PRIVATE NOTE")).toHaveCount(0);
  await buyer.setViewportSize({ width: 375, height: 800 });
  await expectNoHorizontalScroll(buyer);

  const pdf = await buyer.request.get(`/portal/quotes/${quoteId}/pdf`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  for (const hidden of [draftId, otherId]) {
    expect((await buyer.request.get(`/portal/quotes/${hidden}/pdf`)).status()).toBe(404);
    expect((await buyer.goto(`/portal/quotes/${hidden}`))?.status()).toBe(404);
  }

  // Ask for changes: a comment is needed.
  await buyer.goto(`/portal/quotes/${quoteId}`);
  await buyer.getByLabel("Ask for changes").check();
  await buyer.getByRole("button", { name: "Send my changes" }).click();
  await expect(buyer.getByText("Tell us what to change")).toBeVisible();
  await buyer.getByLabel("What should we change?").fill("Please quote 20,000 m² delivered to Mundra.");
  await buyer.getByRole("button", { name: "Send my changes" }).click();
  await expect(buyer.locator('form [role="status"]')).toContainText("Saved");
  await buyer.reload();
  await expect(buyer.getByText(`Changes asked by ${buyerEmail}`)).toBeVisible();

  // The admin sees it and sends the quotation again.
  await admin.reload();
  await expect(portal.getByText("Please quote 20,000 m² delivered to Mundra.")).toBeVisible();
  await portal.getByRole("button", { name: "Send again to the buyer's portal" }).click();
  await expect(portal.getByText(/Shown in the buyer's portal/)).toBeVisible();
  await expect(portal.getByText("Changes asked")).toHaveCount(0);

  // The buyer accepts.
  await buyer.reload();
  await buyer.getByRole("button", { name: "Accept quotation" }).click();
  // The page refreshes after the answer: the form goes and the answer shows.
  await expect(buyer.getByText(`Accepted by ${buyerEmail}`)).toBeVisible();
  await expect(buyer.getByRole("main").getByText("Accepted", { exact: true })).toBeVisible();
  await expect(buyer.getByRole("button", { name: "Accept quotation" })).toHaveCount(0);

  await admin.reload();
  await expect(portal.getByText(`Accepted by ${buyerEmail}`)).toBeVisible();
  const row = await service().from("sales_quotations").select("status").eq("id", quoteId).single();
  expect(row.data?.status).toBe("accepted");
  await adminContext.close();
});

test("a Viewer can read a quotation but not answer it", async ({ browser }) => {
  await service().from("sales_quotations").update({ status: "sent" }).eq("id", draftId);
  const viewer = await portalPage(browser, viewerEmail);
  await viewer.goto(`/portal/quotes/${draftId}`);
  await expect(viewer.getByRole("link", { name: "Download PDF" })).toBeVisible();
  await expect(viewer.getByRole("button", { name: "Accept quotation" })).toHaveCount(0);
  await expect(viewer.getByText("An Owner or Buyer in your team can accept this quotation")).toBeVisible();
});
