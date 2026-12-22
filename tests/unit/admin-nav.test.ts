import { describe, expect, it } from "vitest";
import { findPages, isActivePage, NAV_GROUPS, tabPages, visibleGroups } from "@/lib/admin/nav";

const every = NAV_GROUPS.flatMap((group) => group.pages.map((page) => page.href));

describe("the admin menu", () => {
  it("lists each page once", () => {
    expect(new Set(every).size).toBe(every.length);
  });

  it("shows only the pages an admin may open, and drops empty groups", () => {
    const groups = visibleGroups(["/admin", "/admin/buyers", "/admin/suppliers"]);
    expect(groups.map((group) => [group.title, group.pages.map((page) => page.label)])).toEqual([
      [null, ["Dashboard"]],
      ["Selling", ["Buyers"]],
      ["Buying", ["Suppliers"]],
    ]);
  });

  it("marks a page active on its own pages, but not the dashboard or the team list on theirs", () => {
    expect(isActivePage("/admin/buyers/123", "/admin/buyers")).toBe(true);
    expect(isActivePage("/admin/quotations", "/admin/quotes")).toBe(false);
    expect(isActivePage("/admin/buyers", "/admin")).toBe(false);
    expect(isActivePage("/admin/team/roles", "/admin/team")).toBe(false);
  });

  it("puts up to four pages in the phone's tab bar, filling the places of those not allowed", () => {
    expect(tabPages(every).map((page) => page.label)).toEqual(["Dashboard", "Buyers", "Quotes", "Inbox"]);
    expect(tabPages(["/admin", "/admin/suppliers"]).map((page) => page.label)).toEqual(["Dashboard", "Suppliers"]);
  });

  it("finds pages by the words in their name", () => {
    expect(findPages(NAV_GROUPS, "supp quo").map((page) => page.label)).toEqual(["Supplier quotes"]);
    expect(findPages(NAV_GROUPS, "  ")).toEqual([]);
  });
});
