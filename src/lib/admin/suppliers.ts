import { z } from "zod";
import { BUYER_PRIORITIES, containsPattern, parseScamFilter, whatsappAndScamFields, type BuyerPriority, type PriorityFilter, type ScamFilter, type SortDirection } from "./buyers";
import { applyContactFilters, contactFiltersParam, parseContactFilters, type ContactFilter } from "./contact-filters";
import { line, paragraphs } from "./schemas";

// The suppliers list in the admin: the manufacturers we buy from. Plain module (no server or
// browser APIs), so pages, actions and unit tests share it.

/** The longest search text; anything after it is ignored. */
const SEARCH_MAX = 100;
const PAGE_PATTERN = /^\d{1,6}$/;

/** The columns the list can be sorted by (?sort=); see supplier-sort.ts. Name A to Z unless the address says otherwise. */
export const SUPPLIER_SORTS = ["name", "country", "priority", "added", "updated"] as const;
export type SupplierSort = (typeof SUPPLIER_SORTS)[number];

export type SupplierFilters = {
  /** Part of a supplier name, or "" for no search. */
  q: string;
  /** A country as written on suppliers (matched without case), or "" for all. */
  country: string;
  /** A city as written on suppliers (matched without case), or "" for all. */
  city: string;
  /** Which contact details a supplier must have (or lack); see contact-filters.ts. */
  has: ContactFilter[];
  /** Scam companies: "" shows every supplier, "hide" leaves them out, "only" shows just them. */
  scam: ScamFilter;
  /** "" any supplier, "none" suppliers without a priority, or one priority (same choices as buyers). */
  priority: PriorityFilter;
  sort: SupplierSort;
  dir: SortDirection;
  page: number;
};

type SearchParams = Record<string, string | string[] | undefined>;

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parsePriority(value: string | undefined): PriorityFilter {
  if (value === "none") return "none";
  return (BUYER_PRIORITIES as readonly string[]).includes(value ?? "") ? (value as BuyerPriority) : "";
}

/** The filters in the address of the list. Malformed values fall back to no search and page 1. */
export function parseSupplierFilters(params: SearchParams): SupplierFilters {
  const rawPage = firstValue(params.page);
  const page = rawPage !== undefined && PAGE_PATTERN.test(rawPage) ? Number(rawPage) : 0;
  return {
    q: (firstValue(params.q) ?? "").trim().slice(0, SEARCH_MAX),
    country: (firstValue(params.country) ?? "").trim().slice(0, SEARCH_MAX),
    city: (firstValue(params.city) ?? "").trim().slice(0, SEARCH_MAX),
    has: parseContactFilters(params.has),
    scam: parseScamFilter(params.scam),
    priority: parsePriority(firstValue(params.priority)),
    sort: (SUPPLIER_SORTS as readonly string[]).includes(firstValue(params.sort) ?? "") ? (firstValue(params.sort) as SupplierSort) : "name",
    dir: firstValue(params.dir) === "desc" ? "desc" : "asc",
    page: page >= 1 ? page : 1,
  };
}

/** The address of the list with these filters. Blank filters and page 1 are not written. */
export function suppliersHref(filters: Partial<SupplierFilters>): string {
  const query = new URLSearchParams();
  if (filters.country) query.set("country", filters.country);
  if (filters.city) query.set("city", filters.city);
  if (filters.q) query.set("q", filters.q);
  if (filters.has && filters.has.length > 0) query.set("has", contactFiltersParam(filters.has));
  if (filters.scam) query.set("scam", filters.scam);
  if (filters.priority) query.set("priority", filters.priority);
  if (filters.sort && filters.sort !== "name") query.set("sort", filters.sort);
  if (filters.dir === "desc") query.set("dir", "desc");
  if (filters.page && filters.page > 1) query.set("page", String(filters.page));
  const text = query.toString();
  return text ? `/admin/suppliers?${text}` : "/admin/suppliers";
}

export const supplierSchema = z.object({
  name: z.string({ error: "Enter the company name" }).trim().min(1, "Enter the company name").max(200, "Company must be 200 characters or fewer"),
  country: z.string().trim().max(100, "Country must be 100 characters or fewer").default("").transform((value) => value || "China"),
  city: line("City", 100),
  location: line("Area / address", 200),
  phone: line("Phone", 100),
  mobile: line("Mobile / WeChat", 100),
  ...whatsappAndScamFields,
  email: line("Email", 200),
  website: line("Website", 300),
  priority: z
    .string()
    .trim()
    .default("")
    .refine((value) => value === "" || (BUYER_PRIORITIES as readonly string[]).includes(value), "Choose a priority")
    .transform((value) => (value === "" ? null : (value as BuyerPriority))),
  makes: paragraphs("What they make", 1000),
  payment_terms: line("Payment terms", 300),
  notes: paragraphs("Notes", 5000),
});

/** The filter methods used here, each returning the same kind of query. */
type SupplierChain = {
  eq: (column: string, value: string | boolean) => SupplierChain;
  neq: (column: string, value: string) => SupplierChain;
  or: (filters: string) => SupplierChain;
  ilike: (column: string, pattern: string) => SupplierChain;
  is: (column: string, value: null) => SupplierChain;
};

/** Narrows a query on suppliers to the ones matching every filter of the list (the page is not applied). */
export function applySupplierFilters<Q>(query: Q, filters: SupplierFilters): Q {
  // Typed loosely, as in buyer-list-query.ts: Supabase's builder is too deep for a self-referencing generic.
  let next = query as unknown as SupplierChain;
  if (filters.country) next = next.eq("country", filters.country);
  if (filters.city) next = next.eq("city", filters.city);
  if (filters.q) next = next.ilike("name", containsPattern(filters.q));
  if (filters.scam) next = next.eq("is_scam", filters.scam === "only");
  if (filters.priority === "none") next = next.is("priority", null);
  else if (filters.priority) next = next.eq("priority", filters.priority);
  return applyContactFilters(next, filters.has) as unknown as Q;
}
