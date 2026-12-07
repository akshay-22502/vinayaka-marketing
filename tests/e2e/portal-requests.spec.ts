import { createHash } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { E2E_ADMIN_EMAIL } from "../../scripts/lib/e2e-users";
import { signInWithCookie } from "../support/admin-session";
import { expectNoHorizontalScroll, service, withTimeout } from "../support/admin-e2e";

// Quote requests from the portal: a Buyer asks for a new quote with the default port filled in, then
// asks again from an earlier quotation; the requests land in Admin > Quote requests linked to the
// company. A Viewer cannot ask.

const RUN = Date.now().toString(36);
const company = `E2E portal requests ${RUN}`;
const buyerEmail = `requests-buyer-${RUN}@example.test`;
const viewerEmail = `requests-viewer-${RUN}@example.test`;
let buyerId: string;
let quoteId: string;
let quoteNumber: string;

async function portalPage(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/portal/login");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in code" }).click();
  await expect(page.getByLabel("Code")).toBeVisible();
  const { error } = await service().rpc("create_portal_login_code", {
    p_email: email,
    p_code_hash: createHash("sha256").update(`portal:${email}:626262`).digest("hex"),
    p_ttl_seconds: 600,
  });
  if (error) throw new Error(error.message);
  await page.getByLabel("Code").fill("626262");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Welcome" })).toBeVisible();
  return page;
}

test.beforeAll(async () => {
  await service().from("rate_limits").delete().neq("key", "");
  const made = await service().from("wholesale_buyers").insert([{ company, country: "KE", phone: "+254 700 000 000" }]).select("id").single();
  if (made.error) throw new Error(made.error.message);
  buyerId = (made.data as { id: string }).id;
  const port = await service().from("ports").select("id, name").eq("name", "Mombasa").single();
  if (port.error) throw new Error(port.error.message);
  const location = await service()
    .from("buyer_delivery_locations")
    .insert({ buyer_id: buyerId, kind: "port", port_id: (port.data as { id: string }).id, name: "Mombasa", country: "Kenya", is_default: true });
  if (location.error) throw new Error(location.error.message);
  for (const [email, role] of [
    [buyerEmail, "buyer"],
    [viewerEmail, "viewer"],
  ] as const) {
    const user = await service().auth.admin.createUser({ email, email_confirm: true });
    if (user.error) throw new Error(user.error.message);
    const added = await service().from("portal_members").insert({ buyer_id: buyerId, email, name: role === "buyer" ? "Grace Wanjiru" : "", role, user_id: user.data.user!.id });
    if (added.error) throw new Error(added.error.message);
  }
  const quote = await service()
    .from("sales_quotations")
    .insert({ buyer_id: buyerId, company, payment_terms: "30% advance", status: "sent", currency: "USD", valid_until: "2099-12-31", port_of_discharge: "Mombasa, Kenya" })
    .select("id, quote_number")
    .single();
  if (quote.error) throw new Error(quote.error.message);
  quoteId = (quote.data as { id: string }).id;
  quoteNumber = (quote.data as { quote_number: string }).quote_number;
  const item = await service().from("sales_quotation_items").insert({ quotation_id: quoteId, product_name: "PP Biaxial Geogrid", grade: "BX 30/30", quantity_sqm: 12500, price_per_sqm: 0.6 });
  if (item.error) throw new Error(item.error.message);
});

test.afterAll(async () => {
  await withTimeout(
    (async () => {
      await service().from("quote_requests").delete().eq("company", company);
      await service().from("sales_quotations").delete().eq("company", company);
      await service().from("wholesale_buyers").delete().eq("company", company);
    })(),
    10_000,
    "cleanup",
  );
});

test("a buyer asks for a quote, then asks again from an earlier quotation", async ({ browser }) => {
  const buyer = await portalPage(browser, buyerEmail);
  await buyer.getByRole("link", { name: /Ask for a quote/ }).click();
  await expect(buyer.getByRole("heading", { level: 1, name: "Ask for a quote" })).toBeVisible();
  await expect(buyer.getByLabel("Deliver to")).toHaveValue(/[0-9a-f-]{36}/); // the default port is chosen
  await buyer.setViewportSize({ width: 375, height: 800 });
  await expectNoHorizontalScroll(buyer);

  // Nothing chosen: asks for a product or details.
  await buyer.getByRole("button", { name: "Send request" }).click();
  await expect(buyer.getByText("Choose a product or tell us what you need")).toBeVisible();

  await buyer.getByLabel("Geogrid", { exact: true }).check();
  await buyer.getByLabel("What do you need?").fill("Biaxial geogrid 40/40 kN for a 12 km road.");
  await buyer.getByLabel("Total quantity (optional)").fill("60,000 m²");
  await buyer.getByLabel("Needed by (optional)").fill("March 2027");
  await buyer.getByRole("button", { name: "Send request" }).click();
  await expect(buyer.getByText("Thank you, your quote request was sent.")).toBeVisible();
  const requests = buyer.getByRole("region", { name: "Your quote requests" });
  await expect(requests.getByText("Received")).toBeVisible();
  await expect(requests.getByText(/to Mombasa, Kenya \(port\)/)).toBeVisible();

  const saved = await service().from("quote_requests").select("*").eq("buyer_id", buyerId).single();
  expect(saved.error).toBeNull();
  expect(saved.data).toMatchObject({
    name: "Grace Wanjiru",
    company,
    email: buyerEmail,
    phone: "+254 700 000 000",
    country: "IN",
    categories: ["geogrid"],
    quantity: "60,000 m²",
    project_location: "Mombasa, Kenya (port)",
    source: "buyer portal",
    requested_by: buyerEmail,
    from_quotation_id: null,
    status: "new",
  });
  expect(saved.data.message).toBe("Biaxial geogrid 40/40 kN for a 12 km road.\n\nNeeded by: March 2027");

  // Request again from the quotation: its products are filled in.
  await buyer.goto(`/portal/quotes/${quoteId}`);
  await buyer.getByRole("link", { name: "Request again" }).click();
  await expect(buyer.getByText(`Asking again for the products of quotation ${quoteNumber}`)).toBeVisible();
  await expect(buyer.getByLabel("What do you need?")).toHaveValue("PP Biaxial Geogrid - BX 30/30: 12,500 m²");
  await buyer.getByLabel("Deliver to").selectOption("other");
  await buyer.getByRole("button", { name: "Send request" }).click();
  await expect(buyer.getByText("Enter the port or site to deliver to")).toBeVisible();
  await buyer.getByLabel("Port or site").fill("Dar es Salaam port");
  await buyer.getByRole("button", { name: "Send request" }).click();
  await expect(buyer.getByText("Thank you, your quote request was sent.")).toBeVisible();

  const again = await service().from("quote_requests").select("message, project_location, from_quotation_id").eq("buyer_id", buyerId).not("from_quotation_id", "is", null).single();
  expect(again.data).toMatchObject({ project_location: "Dar es Salaam port", from_quotation_id: quoteId });
  expect(again.data?.message).toContain(`Same as quotation ${quoteNumber}`);

  // The admin sees where it came from.
  const adminContext = await browser.newContext();
  await signInWithCookie(adminContext, E2E_ADMIN_EMAIL);
  const admin = await adminContext.newPage();
  await admin.goto("/admin/quotes");
  await expect(admin.getByText("From buyer portal").first()).toBeVisible();
  await admin.goto(`/admin/quotes/${saved.data.id}`);
  await expect(admin.getByText(`Buyer portal, sent by ${buyerEmail}`)).toBeVisible();
  await expect(admin.getByRole("link", { name: "Make a quotation" })).toHaveAttribute("href", `/admin/quotations/new?buyer=${buyerId}`);
  await admin.goto(`/admin/buyers/${buyerId}`);
  await expect(admin.getByRole("region", { name: "Quote requests from the portal" }).getByRole("listitem")).toHaveCount(2);
  await adminContext.close();
});

test("a Viewer cannot ask for a quote", async ({ browser }) => {
  const viewer = await portalPage(browser, viewerEmail);
  await viewer.goto("/portal/quotes");
  await expect(viewer.getByRole("link", { name: "Ask for a quote" })).toHaveCount(0);
  await viewer.goto("/portal/quotes/request");
  await expect(viewer.getByText("Your role can view quotations but not ask for new ones")).toBeVisible();
  await expect(viewer.getByRole("button", { name: "Send request" })).toHaveCount(0);
});
