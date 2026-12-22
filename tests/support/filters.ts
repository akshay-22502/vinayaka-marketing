import { expect, type Locator, type Page } from "@playwright/test";

/**
 * The choices of one filter on an admin list ("Country", "Contact", ...). Each filter is a button
 * that says what it is set to ("Country: India"); tapping it shows its links in a group named
 * "Filter by <label>". Opens the filter (and "More filters" before it when it is in there) unless it is open already (Contact stays open after a pick).
 */
export async function openFilter(page: Page, label: string): Promise<Locator> {
  const group = page.getByRole("group", { name: `Filter by ${label.toLowerCase()}` });
  if (!(await group.isVisible())) {
    const button = page.getByRole("button", { name: new RegExp(`^${label}:`) });
    // The filters used less often are behind "More filters".
    if (!(await button.isVisible())) await page.getByRole("button", { name: /^More filters/ }).click();
    await button.click();
  }
  await expect(group).toBeVisible();
  return group;
}
