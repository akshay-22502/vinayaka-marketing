import { expect, test } from "@playwright/test";
import { E2E_ADMIN_EMAIL } from "../../scripts/lib/e2e-users";
import { signInWithCookie } from "../support/admin-session";
import { expectNoHorizontalScroll, saveForm, service, withTimeout } from "../support/admin-e2e";

// People at a company (/admin/people), as the signed-in admin: add people from a buyer's page, make
// one the main contact (copied into the buyer's contact person), find them in the People list, and
// delete them. The buyer is made with the service role and deleted after each test.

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

test("people are added to a buyer, one is the main contact, and they can be found and deleted", async ({ page }) => {
  const name = company("people");
  const created = await service().from("wholesale_buyers").insert({ company: name, country: "IN" }).select("id").single();
  expect(created.error).toBeNull();
  const buyerId = (created.data as { id: string }).id;

  await page.goto(`/admin/buyers/${buyerId}`);
  const people = page.getByRole("region", { name: "People" });
  await expect(people.getByText("No people yet.")).toBeVisible();
  await people.getByRole("link", { name: "Add a person" }).click();

  // The company is already chosen; a missing name is refused.
  await expect(page.getByRole("heading", { level: 1, name: "Add a person" })).toBeVisible();
  await saveForm(page);
  await expect(page.locator('form [role="alert"]').filter({ hasText: "Enter the name" })).toBeVisible();

  await page.getByLabel("Title").selectOption("Mr.");
  await page.getByLabel("Name", { exact: true }).fill("Nevon Naidoo");
  await page.getByLabel("Position").fill("Sales Manager");
  await page.getByLabel("Mobile", { exact: true }).fill("+27 63 029 0809");
  await page.getByLabel("Email").fill("sales@example.com");
  await saveForm(page);

  // Back on the buyer's page: the first person is the main contact.
  await expect(page).toHaveURL(new RegExp(`/admin/buyers/${buyerId}`));
  await expect(people.getByText("Mr. Nevon Naidoo")).toBeVisible();
  await expect(people.getByText("Main contact")).toBeVisible();
  await expect(people.getByText("Sales Manager")).toBeVisible();
  await expect(people.getByRole("link", { name: "WhatsApp" })).toHaveAttribute("href", "https://wa.me/27630290809");
  await expect(people.getByRole("link", { name: "Email" })).toHaveAttribute("href", "mailto:sales@example.com");
  const first = await service().from("wholesale_buyers").select("contact_person").eq("id", buyerId).single();
  expect(first.data?.contact_person).toBe("Mr. Nevon Naidoo");

  // A second person, made the main contact.
  await people.getByRole("link", { name: "Add a person" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Priya Shah");
  await page.getByLabel("Position").fill("Purchase Head");
  await page.getByRole("checkbox", { name: "Main contact" }).check();
  await saveForm(page);
  await expect(people.getByRole("listitem").filter({ hasText: "Priya Shah" }).getByText("Main contact")).toBeVisible();
  await expect(people.getByRole("listitem").filter({ hasText: "Nevon Naidoo" }).getByText("Main contact")).toHaveCount(0);
  const second = await service().from("wholesale_buyers").select("contact_person").eq("id", buyerId).single();
  expect(second.data?.contact_person).toBe("Priya Shah");

  // The People list finds them by company name and by position.
  await page.goto(`/admin/people?q=${encodeURIComponent(name)}`);
  await expect(page.getByRole("main").getByRole("link", { name: "Mr. Nevon Naidoo" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Priya Shah" })).toBeVisible();
  await page.goto(`/admin/people?q=${encodeURIComponent("Purchase Head")}`);
  await expect(page.getByRole("main").getByRole("link", { name: "Priya Shah" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Mr. Nevon Naidoo" })).toHaveCount(0);
  await expectNoHorizontalScroll(page);

  // Deleting the main contact hands it to the person who is left.
  await page.getByRole("main").getByRole("link", { name: "Priya Shah" }).click();
  await page.getByRole("button", { name: "Delete person" }).click();
  await page.getByRole("button", { name: "Yes, delete" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/buyers/${buyerId}`));
  await expect(people.getByText("Priya Shah")).toHaveCount(0);
  await expect(people.getByRole("listitem").filter({ hasText: "Nevon Naidoo" }).getByText("Main contact")).toBeVisible();
  const third = await service().from("wholesale_buyers").select("contact_person").eq("id", buyerId).single();
  expect(third.data?.contact_person).toBe("Mr. Nevon Naidoo");
});
