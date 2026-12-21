// Who may do what in the admin panel. The rules live in the database (migration
// 20261210000201_admin_roles.sql): admin_my_access() gives the signed-in person's levels, and every
// row level security policy checks the same levels and countries. This file names the sections and
// turns that answer into checks for menus and pages. Pure, so it is unit-tested.

import { BUYER_COUNTRIES } from "./buyers";

/** Every part of the admin panel that can be given to a person. Keep in step with admin_section_valid() in SQL. */
export const ADMIN_SECTIONS = [
  "inbox",
  "analytics",
  "exports",
  "buyers",
  "buyer_types",
  "people",
  "campaigns",
  "quotes",
  "quotations",
  "prices",
  "suppliers",
  "supplier_quotes",
  "purchases",
  "ports",
  "document_categories",
  "products",
  "categories",
  "applications",
  "certifications",
  "projects",
  "settings",
] as const;
export type AdminSection = (typeof ADMIN_SECTIONS)[number];

export const SECTION_LABELS: Record<AdminSection, string> = {
  inbox: "Inbox",
  analytics: "Analytics",
  exports: "Excel / PDF downloads",
  buyers: "Buyers",
  buyer_types: "Buyer types",
  people: "People",
  campaigns: "Campaigns",
  quotes: "Quote requests",
  quotations: "Quote maker",
  prices: "Price tracker",
  suppliers: "Suppliers",
  supplier_quotes: "Supplier quotes",
  purchases: "Purchases",
  ports: "Ports",
  document_categories: "Document categories",
  products: "Products",
  categories: "Categories",
  applications: "Applications",
  certifications: "Certifications",
  projects: "Projects",
  settings: "Settings",
};

/** The sections in the order and groups the role and person forms show them. */
export const SECTION_GROUPS: readonly { title: string; sections: readonly AdminSection[] }[] = [
  { title: "General", sections: ["inbox", "analytics", "exports"] },
  { title: "Selling", sections: ["buyers", "buyer_types", "people", "campaigns", "quotes", "quotations", "prices"] },
  { title: "Buying", sections: ["suppliers", "supplier_quotes", "purchases", "ports", "document_categories"] },
  { title: "Website", sections: ["products", "categories", "applications", "certifications", "projects", "settings"] },
];

/** 0 hidden, 1 view, 2 view and edit. */
export type SectionLevel = 0 | 1 | 2;
export const LEVEL_LABELS: Record<SectionLevel, string> = { 0: "Hidden", 1: "View", 2: "Edit" };
export type NeededLevel = "view" | "edit";

/** What the signed-in admin may do. countries null = every country. */
export type AdminAccess = {
  userId: string;
  name: string;
  isSuper: boolean;
  countries: string[] | null;
  sections: Partial<Record<AdminSection, SectionLevel>>;
};

export function isAdminSection(value: unknown): value is AdminSection {
  return typeof value === "string" && (ADMIN_SECTIONS as readonly string[]).includes(value);
}

export function isSectionLevel(value: unknown): value is SectionLevel {
  return value === 0 || value === 1 || value === 2;
}

/** Turns admin_my_access()'s JSON into AdminAccess; anything it cannot read becomes "nothing allowed". */
export function parseAccess(userId: string, raw: unknown): AdminAccess {
  const value = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const sections: AdminAccess["sections"] = {};
  if (value.sections && typeof value.sections === "object") {
    for (const [key, level] of Object.entries(value.sections as Record<string, unknown>)) {
      if (isAdminSection(key) && isSectionLevel(level)) sections[key] = level;
    }
  }
  const isSuper = value.super === true;
  const countries = Array.isArray(value.countries) ? value.countries.filter((c): c is string => typeof c === "string") : null;
  return {
    userId,
    name: typeof value.name === "string" ? value.name : "",
    isSuper,
    countries: isSuper ? null : countries,
    sections,
  };
}

export function sectionLevel(access: AdminAccess, section: AdminSection): SectionLevel {
  return access.isSuper ? 2 : (access.sections[section] ?? 0);
}

export function canView(access: AdminAccess, section: AdminSection): boolean {
  return sectionLevel(access, section) >= 1;
}

export function canEdit(access: AdminAccess, section: AdminSection): boolean {
  return sectionLevel(access, section) >= 2;
}

export function allows(access: AdminAccess, section: AdminSection, needed: NeededLevel): boolean {
  return needed === "edit" ? canEdit(access, section) : canView(access, section);
}

/** Whether the admin sees every country's data. */
export function seesAllCountries(access: AdminAccess): boolean {
  return access.isSuper || access.countries === null;
}

/** The admin page each section lives on (exports have none). */
export const SECTION_PATHS: Partial<Record<AdminSection, string>> = {
  inbox: "/admin/inbox",
  analytics: "/admin/analytics",
  buyers: "/admin/buyers",
  buyer_types: "/admin/buyer-types",
  people: "/admin/people",
  campaigns: "/admin/campaigns",
  quotes: "/admin/quotes",
  quotations: "/admin/quotations",
  prices: "/admin/prices",
  suppliers: "/admin/suppliers",
  supplier_quotes: "/admin/supplier-quotes",
  purchases: "/admin/purchases",
  ports: "/admin/ports",
  document_categories: "/admin/document-categories",
  products: "/admin/products",
  categories: "/admin/categories",
  applications: "/admin/applications",
  certifications: "/admin/certifications",
  projects: "/admin/projects",
  settings: "/admin/settings",
};

/** The menu links the admin may open: the dashboard, their sections, and the team pages for a super admin. */
export function allowedPaths(access: AdminAccess): string[] {
  const paths = ["/admin"];
  for (const section of ADMIN_SECTIONS) {
    const path = SECTION_PATHS[section];
    if (path && canView(access, section)) paths.push(path);
    // WhatsApp campaigns are part of the Campaigns section.
    if (section === "campaigns" && canView(access, section)) paths.push("/admin/whatsapp");
    // Supplier rates are part of the Suppliers section.
    if (section === "suppliers" && canView(access, section)) paths.push("/admin/supplier-rates");
  }
  if (access.isSuper) paths.push("/admin/team", "/admin/team/roles", "/admin/team/log");
  return paths;
}

// Countries a person can be limited to ------------------------------------------------------------

/** Countries we buy from that are not also buyer countries (suppliers keep their country as a name). */
export const SUPPLIER_ONLY_COUNTRIES = ["CN", "SA", "ES", "CA", "TR", "VN", "TH", "MY", "KR"] as const;

const SUPPLIER_COUNTRY_NAMES: Record<string, string> = {
  CN: "China",
  SA: "Saudi Arabia",
  ES: "Spain",
  CA: "Canada",
  TR: "Turkey",
  VN: "Vietnam",
  TH: "Thailand",
  MY: "Malaysia",
  KR: "South Korea",
};

/** Every country a person can be given, buyer countries first. */
export const TEAM_COUNTRIES: readonly string[] = [...BUYER_COUNTRIES, ...SUPPLIER_ONLY_COUNTRIES];

export function supplierCountryName(code: string): string | undefined {
  return SUPPLIER_COUNTRY_NAMES[code];
}
