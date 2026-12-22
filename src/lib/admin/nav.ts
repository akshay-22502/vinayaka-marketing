// The admin's pages, grouped by the job you are doing. Shared by the menu, the phone tab bar and
// Find, so a page is added in one place.

export type NavPage = { label: string; href: string };
export type NavGroup = { title: string | null; pages: readonly NavPage[]; /** Folded away on a computer until opened. */ folded?: boolean };

export const NAV_GROUPS: readonly NavGroup[] = [
  {
    title: null,
    pages: [
      { label: "Dashboard", href: "/admin" },
      { label: "Inbox", href: "/admin/inbox" },
      { label: "Analytics", href: "/admin/analytics" },
    ],
  },
  {
    title: "Selling",
    pages: [
      { label: "Buyers", href: "/admin/buyers" },
      { label: "People", href: "/admin/people" },
      { label: "Campaigns", href: "/admin/campaigns" },
      { label: "WhatsApp campaigns", href: "/admin/whatsapp" },
      { label: "Quotes", href: "/admin/quotes" },
      { label: "Quote maker", href: "/admin/quotations" },
      { label: "Price tracker", href: "/admin/prices" },
    ],
  },
  {
    title: "Buying",
    pages: [
      { label: "Suppliers", href: "/admin/suppliers" },
      { label: "Supplier rates", href: "/admin/supplier-rates" },
      { label: "Supplier quotes", href: "/admin/supplier-quotes" },
      { label: "Purchases", href: "/admin/purchases" },
    ],
  },
  {
    title: "Website",
    pages: [
      { label: "Products", href: "/admin/products" },
      { label: "Categories", href: "/admin/categories" },
      { label: "Applications", href: "/admin/applications" },
      { label: "Certifications", href: "/admin/certifications" },
      { label: "Projects", href: "/admin/projects" },
    ],
  },
  {
    // The lists and settings you touch once in a while.
    title: "Setup and team",
    folded: true,
    pages: [
      { label: "Settings", href: "/admin/settings" },
      { label: "Buyer types", href: "/admin/buyer-types" },
      { label: "Ports", href: "/admin/ports" },
      { label: "Document categories", href: "/admin/document-categories" },
      { label: "Team members", href: "/admin/team" },
      { label: "Roles", href: "/admin/team/roles" },
      { label: "Sign-in log", href: "/admin/team/log" },
    ],
  },
];

export function isActivePage(pathname: string, href: string): boolean {
  if (href === "/admin" || href === "/admin/team") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** The groups with only the pages this admin may open; empty groups are left out. */
export function visibleGroups(allowed: readonly string[]): NavGroup[] {
  return NAV_GROUPS.map((group) => ({ ...group, pages: group.pages.filter(({ href }) => allowed.includes(href)) })).filter(
    (group) => group.pages.length > 0,
  );
}

/** The phone's tab bar: the pages used most, in this order, as many as the admin may open (up to four). */
const TAB_ORDER: readonly NavPage[] = [
  { label: "Dashboard", href: "/admin" },
  { label: "Buyers", href: "/admin/buyers" },
  { label: "Quotes", href: "/admin/quotes" },
  { label: "Inbox", href: "/admin/inbox" },
  { label: "Suppliers", href: "/admin/suppliers" },
  { label: "Products", href: "/admin/products" },
];

export function tabPages(allowed: readonly string[]): NavPage[] {
  return TAB_ORDER.filter(({ href }) => allowed.includes(href)).slice(0, 4);
}

/** Pages whose name has every word typed, for Find. */
export function findPages(groups: readonly NavGroup[], query: string): NavPage[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return groups.flatMap((group) => group.pages).filter((page) => words.every((word) => page.label.toLowerCase().includes(word)));
}
