import { logFilterSummary } from "./buyer-logs";
import { sortLabel } from "./buyer-sort";
import { countryName } from "@/lib/format";
import { BUYER_PRIORITY_LABELS, BUYER_STATUS_LABELS, MAPS_FILTER_LABELS, SCAM_FILTER_LABELS, buyerCountryNames, companyWhatsapp, type BuyerFilters, type BuyerPriority, type BuyerStatus } from "./buyers";
import { CONTACT_FILTER_LABELS } from "./contact-filters";
import { supplierSortLabel } from "./supplier-sort";
import type { SupplierFilters } from "./suppliers";

// The Excel and PDF downloads of Admin > Buyers and Admin > Suppliers: which columns they have and
// how each row is written. Plain module (no server or browser APIs), so the export routes and
// unit tests share it. Each download holds every row matching the list's filters, not one page.

export const EXPORT_FORMATS = ["xlsx", "pdf"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export function parseExportFormat(value: string | null): ExportFormat | null {
  return EXPORT_FORMATS.find((format) => format === value) ?? null;
}

/** One column of a download. `pdf` is its share of the PDF table width; absent means Excel only. */
export type ExportColumn = { header: string; width: number; pdf?: number };

export type ExportTable = {
  title: string;
  /** "Country: India · Status: Contacted", or "" when nothing is filtered. */
  filterSummary: string;
  columns: readonly ExportColumn[];
  rows: string[][];
};

/** A person at a company, from Admin > People. */
export type ExportPerson = {
  title: string;
  name: string;
  position: string;
  phone: string;
  mobile: string;
  email: string;
  is_primary: boolean;
};

export type BuyerExportRow = {
  id: string;
  company: string;
  country: string;
  buyer_type: string;
  buyer_types: { name: string } | null;
  interested_in: string;
  location: string;
  city: string;
  state: string;
  contact_person: string;
  phone: string;
  mobile: string;
  whatsapp: string;
  is_scam: boolean;
  scam_reason: string;
  email: string;
  website: string;
  priority: BuyerPriority | null;
  status: string;
  email_opt_out: boolean;
};

export type SupplierExportRow = {
  id: string;
  name: string;
  country: string;
  location: string;
  city: string;
  contact_person: string;
  phone: string;
  mobile: string;
  whatsapp: string;
  is_scam: boolean;
  scam_reason: string;
  email: string;
  website: string;
  makes: string;
  payment_terms: string;
  priority: string | null;
  created_at: string;
  updated_at: string;
};

export const BUYER_EXPORT_COLUMNS = [
  "id",
  "company",
  "country",
  "buyer_type",
  "buyer_types(name)",
  "interested_in",
  "location",
  "city",
  "state",
  "contact_person",
  "phone",
  "mobile",
  "whatsapp",
  "is_scam",
  "scam_reason",
  "email",
  "website",
  "priority",
  "status",
  "email_opt_out",
].join(", ");

export const SUPPLIER_EXPORT_COLUMNS = ["id", "name", "country", "location", "city", "contact_person", "phone", "mobile", "whatsapp", "is_scam", "scam_reason", "email", "website", "makes", "payment_terms", "priority", "created_at", "updated_at"].join(", ");

/** "Mr. Nevon Naidoo, Sales Manager". */
function personName(person: ExportPerson): string {
  const name = [person.title, person.name].map((part) => part.trim()).filter(Boolean).join(" ");
  return [name, person.position.trim()].filter(Boolean).join(", ");
}

/** "Mr. Nevon Naidoo, Sales Manager, +27 63..., sales@...": one line per person. */
export function peopleText(people: readonly ExportPerson[]): string {
  return [...people]
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))
    .map((person) => [personName(person), person.phone.trim(), person.mobile.trim(), person.email.trim()].filter(Boolean).join(", "))
    .filter(Boolean)
    .join("\n");
}

/** The main contact as written on the list ("Mr. Nevon Naidoo, Sales Manager"), falling back to the company's contact person text. */
export function mainContact(contactPerson: string, people: readonly ExportPerson[]): string {
  const main = people.find((person) => person.is_primary) ?? people[0];
  return main ? personName(main) : contactPerson.trim();
}

/**
 * The full address in one line: area / street, city, state, country. A part already written in an
 * earlier one ("... Jaipur 302021" then "Jaipur") is left out.
 */
export function exportAddress(parts: readonly string[]): string {
  const out: string[] = [];
  for (const part of parts) {
    const text = part.trim();
    if (!text) continue;
    const word = new RegExp(`(^|[^\\p{L}])${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}])`, "iu");
    if (out.some((earlier) => word.test(earlier))) continue;
    out.push(text);
  }
  return out.join(", ");
}

/** Phone, mobile and WhatsApp in one cell, without repeating a number. */
function phones(phone: string, mobile: string, whatsapp = ""): string {
  const out: string[] = [];
  for (const part of [phone, mobile]) {
    const text = part.trim();
    if (text && !out.includes(text)) out.push(text);
  }
  const wa = whatsapp.trim();
  if (wa && !out.includes(wa)) out.push(`WhatsApp ${wa}`);
  return out.join("\n");
}

/** The company name as the PDF and Excel show it: "[SCAM] Name" for a company marked as a scam. */
function companyName(name: string, isScam: boolean): string {
  return isScam ? `[SCAM] ${name}` : name;
}

const BUYER_COLUMNS: ExportColumn[] = [
  { header: "Company", width: 34, pdf: 16 },
  { header: "Type", width: 14, pdf: 9 },
  { header: "Address", width: 40, pdf: 18 },
  { header: "City", width: 16 },
  { header: "State", width: 16 },
  { header: "Country", width: 13 },
  { header: "Contact person", width: 28, pdf: 13 },
  { header: "Phone", width: 20 },
  { header: "Mobile", width: 20 },
  { header: "WhatsApp", width: 20 },
  { header: "Phone / mobile", width: 0, pdf: 12 },
  { header: "Email", width: 32, pdf: 19 },
  { header: "Website", width: 28, pdf: 13 },
  { header: "All people", width: 50 },
  { header: "Description", width: 30 },
  { header: "Interested in", width: 30 },
  { header: "Priority", width: 10 },
  { header: "Status", width: 15 },
  { header: "Unsubscribed", width: 13 },
  { header: "Scam", width: 8 },
  { header: "Why it is a scam", width: 40 },
];

const SUPPLIER_COLUMNS: ExportColumn[] = [
  { header: "Company", width: 34, pdf: 17 },
  { header: "Address", width: 40, pdf: 21 },
  { header: "City", width: 16 },
  { header: "Country", width: 13 },
  { header: "Contact person", width: 28, pdf: 14 },
  { header: "Phone", width: 20 },
  { header: "Mobile / WeChat", width: 22 },
  { header: "WhatsApp", width: 20 },
  { header: "Phone / mobile", width: 0, pdf: 12 },
  { header: "Email", width: 32, pdf: 21 },
  { header: "Website", width: 28, pdf: 15 },
  { header: "All people", width: 50 },
  { header: "What they make", width: 40 },
  { header: "Payment terms", width: 30 },
  { header: "Priority", width: 10 },
  { header: "Scam", width: 8 },
  { header: "Why it is a scam", width: 40 },
];

/** The columns of one format, with each row cut down to match. */
export function tableFor(table: ExportTable, format: ExportFormat): ExportTable {
  const keep = table.columns.map((column, index) => ({ column, index })).filter(({ column }) => (format === "pdf" ? column.pdf !== undefined : column.width > 0));
  return {
    ...table,
    columns: keep.map(({ column }) => column),
    rows: table.rows.map((row) => keep.map(({ index }) => row[index] ?? "")),
  };
}

export function buyerExportTable(
  rows: readonly BuyerExportRow[],
  people: ReadonlyMap<string, ExportPerson[]>,
  filters: BuyerFilters,
  campaignName: string | null,
  typeName: string | null = null,
): ExportTable {
  return {
    title: "Wholesale buyers",
    filterSummary: buyerFilterSummary(filters, campaignName, typeName),
    columns: BUYER_COLUMNS,
    rows: rows.map((row) => {
      const atCompany = people.get(row.id) ?? [];
      const country = countryName(row.country);
      return [
        companyName(row.company, row.is_scam),
        row.buyer_types?.name ?? "",
        exportAddress([row.location, row.city, row.state, country]),
        row.city,
        row.state,
        country,
        mainContact(row.contact_person, atCompany),
        row.phone,
        row.mobile,
        row.whatsapp,
        phones(row.phone, row.mobile, companyWhatsapp(row)),
        row.email,
        row.website,
        peopleText(atCompany),
        row.buyer_type,
        row.interested_in,
        row.priority ? BUYER_PRIORITY_LABELS[row.priority] : "",
        BUYER_STATUS_LABELS[row.status as BuyerStatus] ?? row.status,
        row.email_opt_out ? "Yes" : "",
        row.is_scam ? "Yes" : "",
        row.is_scam ? row.scam_reason : "",
      ];
    }),
  };
}

export function supplierExportTable(rows: readonly SupplierExportRow[], people: ReadonlyMap<string, ExportPerson[]>, filters: SupplierFilters): ExportTable {
  return {
    title: "Suppliers",
    filterSummary: supplierFilterSummary(filters),
    columns: SUPPLIER_COLUMNS,
    rows: rows.map((row) => {
      const atCompany = people.get(row.id) ?? [];
      return [
        companyName(row.name, row.is_scam),
        exportAddress([row.location, row.city, row.country]),
        row.city,
        row.country,
        mainContact(row.contact_person, atCompany),
        row.phone,
        row.mobile,
        row.whatsapp,
        phones(row.phone, row.mobile, companyWhatsapp(row)),
        row.email,
        row.website,
        peopleText(atCompany),
        row.makes,
        row.payment_terms,
        row.priority ? (BUYER_PRIORITY_LABELS[row.priority as keyof typeof BUYER_PRIORITY_LABELS] ?? "") : "",
        row.is_scam ? "Yes" : "",
        row.is_scam ? row.scam_reason : "",
      ];
    }),
  };
}

function contactSummary(has: BuyerFilters["has"]): string {
  return has.length > 0 ? `Contact: ${has.map((filter) => CONTACT_FILTER_LABELS[filter]).join(" or ")}` : "";
}

export function buyerFilterSummary(filters: BuyerFilters, campaignName: string | null, typeName: string | null = null): string {
  const parts = [
    filters.country.length > 0 ? `Country: ${buyerCountryNames(filters.country, countryName).join(" or ")}` : "",
    filters.type === "none" ? "Type: No type set" : filters.type ? `Type: ${typeName ?? "One type"}` : "",
    filters.city ? `City: ${filters.city}` : "",
    filters.status ? `Company status: ${BUYER_STATUS_LABELS[filters.status]}` : "",
    filters.q ? `Search: "${filters.q}"` : "",
    contactSummary(filters.has),
    filters.campaign === "none" ? "Campaign: No campaign yet" : filters.campaign === "any" ? "Campaign: Got a campaign" : filters.campaign ? `Campaign: Got ${campaignName ?? "a campaign"}` : "",
    filters.emailLog ? `Email log: ${logFilterSummary("email", filters.emailLog)}` : "",
    filters.callLog ? `Call log: ${logFilterSummary("call", filters.callLog)}` : "",
    filters.campaignLog ? `Campaign log: ${logFilterSummary("campaign", filters.campaignLog)}` : "",
    filters.scam ? `Scam: ${SCAM_FILTER_LABELS[filters.scam]}` : "",
    filters.maps ? `Google Maps: ${MAPS_FILTER_LABELS[filters.maps]}` : "",
    filters.priority === "none" ? "Priority: No priority set" : filters.priority ? `Priority: ${BUYER_PRIORITY_LABELS[filters.priority]}` : "",
    filters.sort !== "company" || filters.dir !== "asc" ? `Sorted by ${sortLabel(filters.sort, filters.dir)}` : "",
  ];
  return parts.filter(Boolean).join(" · ");
}

export function supplierFilterSummary(filters: SupplierFilters): string {
  const parts = [filters.country ? `Country: ${filters.country}` : "", filters.city ? `City: ${filters.city}` : "", filters.q ? `Search: "${filters.q}"` : "", contactSummary(filters.has),
    filters.scam ? `Scam: ${SCAM_FILTER_LABELS[filters.scam]}` : "",
    filters.priority === "none" ? "Priority: No priority set" : filters.priority ? `Priority: ${BUYER_PRIORITY_LABELS[filters.priority]}` : "",
    filters.sort !== "name" || filters.dir !== "asc" ? `Sorted by ${supplierSortLabel(filters.sort, filters.dir)}` : "",
  ];
  return parts.filter(Boolean).join(" · ");
}

/** "terratech-buyers-2026-12-08.xlsx": the list and the day it was made, in India time. */
export function exportFileName(list: "buyers" | "suppliers", format: ExportFormat, now: Date = new Date()): string {
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return `terratech-${list}-${ist.toISOString().slice(0, 10)}.${format}`;
}

/** The download address for the list with these filters: the list's own query plus ?format=. */
export function exportHref(listHref: string, format: ExportFormat): string {
  const [path, query = ""] = listHref.split("?");
  const params = new URLSearchParams(query);
  params.delete("page");
  params.set("format", format);
  return `${path}/export?${params.toString()}`;
}
