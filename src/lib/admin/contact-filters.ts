// The "Contact" filter on the buyers and suppliers lists: which contact details a row has. Plain
// module (no server or browser APIs), so pages and unit tests share it.
//
// In the address it is ?has=email,no-phone,... Several can be picked at once and a row matches
// when ANY of them holds, so "No email" + "No phone" lists rows missing an email, a phone, or both.
// The Contact filter still narrows together with the other filters (country, status, ...). "Phone" counts the Phone field or the
// Mobile / WhatsApp field. "contact" (the first pill) is a way to reach them: email or any phone.

export const CONTACT_FIELDS = ["contact", "email", "phone", "whatsapp", "website", "person"] as const;
export type ContactField = (typeof CONTACT_FIELDS)[number];

/** A field that must be filled in ("email") or must be blank ("no-email"). */
export type ContactFilter = ContactField | `no-${ContactField}`;

/** The filters offered, in the order they show. */
export const CONTACT_FILTERS: readonly ContactFilter[] = ["contact", "email", "phone", "whatsapp", "website", "person", "no-contact", "no-email", "no-phone"];

export const CONTACT_FILTER_LABELS: Record<ContactFilter, string> = {
  contact: "Has email or phone",
  email: "Has email",
  phone: "Has phone",
  whatsapp: "Has WhatsApp",
  website: "Has website",
  person: "Has contact person",
  "no-contact": "No email or phone",
  "no-email": "No email",
  "no-phone": "No phone",
  "no-whatsapp": "No WhatsApp",
  "no-website": "No website",
  "no-person": "No contact person",
};
// "No WhatsApp", "No website" and "No contact person" are understood in the address but not offered as pills.

const ALL_FILTERS = Object.keys(CONTACT_FILTER_LABELS) as ContactFilter[];

/** The contact filters in ?has=, in a fixed order, without unknown or repeated values. */
export function parseContactFilters(value: string | string[] | undefined): ContactFilter[] {
  const text = (Array.isArray(value) ? value.join(",") : (value ?? "")).slice(0, 200);
  const wanted = new Set(text.split(",").map((part) => part.trim().toLowerCase()));
  const picked = ALL_FILTERS.filter((filter) => wanted.has(filter));
  // "Has email" and "No email" together match nothing; keep only the "has" one.
  return picked.filter((filter) => !(filter.startsWith("no-") && picked.includes(filter.slice(3) as ContactFilter)));
}

/** The value for ?has=, or "" when no contact filter is picked. */
export function contactFiltersParam(filters: readonly ContactFilter[]): string {
  return ALL_FILTERS.filter((filter) => filters.includes(filter)).join(",");
}

/**
 * The filters after tapping one pill: it is switched off if it was on, otherwise switched on, and
 * its opposite ("Has email" against "No email") is switched off.
 */
export function toggleContactFilter(filters: readonly ContactFilter[], filter: ContactFilter): ContactFilter[] {
  if (filters.includes(filter)) return filters.filter((other) => other !== filter);
  const opposite = (filter.startsWith("no-") ? filter.slice(3) : `no-${filter}`) as ContactFilter;
  return [...filters.filter((other) => other !== opposite), filter];
}

/** The columns behind each field. Blank means "", as every one of them is `text not null default ''`. */
const COLUMNS: Record<ContactField, readonly string[]> = {
  contact: ["email", "phone", "mobile"],
  email: ["email"],
  phone: ["phone", "mobile"],
  // The WhatsApp number, or the mobile when that is left blank (as companyWhatsapp() reads it).
  whatsapp: ["whatsapp", "mobile"],
  website: ["website"],
  person: ["contact_person"],
};

type FilterableQuery<Q> = {
  eq: (column: string, value: string) => Q;
  neq: (column: string, value: string) => Q;
  or: (filters: string) => Q;
};

/** The PostgREST condition for one filter, for use inside or=(...). */
function condition(filter: ContactFilter): string {
  const missing = filter.startsWith("no-");
  const columns = COLUMNS[(missing ? filter.slice(3) : filter) as ContactField];
  const parts = columns.map((column) => `${column}.${missing ? "eq" : "neq"}.""`);
  if (parts.length === 1) return parts[0];
  // Missing means every column is blank; having means any one is filled in.
  return `${missing ? "and" : "or"}(${parts.join(",")})`;
}

/** Narrows a Supabase query on wholesale_buyers or suppliers to rows matching any of the contact filters. */
export function applyContactFilters<Q extends FilterableQuery<Q>>(query: Q, filters: readonly ContactFilter[]): Q {
  if (filters.length === 0) return query;
  if (filters.length === 1) {
    const filter = filters[0];
    const missing = filter.startsWith("no-");
    const columns = COLUMNS[(missing ? filter.slice(3) : filter) as ContactField];
    if (missing) {
      let next = query;
      for (const column of columns) next = next.eq(column, "");
      return next;
    }
    if (columns.length === 1) return query.neq(columns[0], "");
  }
  // One or=(...) holds them all, so the Contact filter widens within itself but still ANDs with
  // the other filters on the list.
  const parts = filters.map(condition).map((part) => (part.startsWith("or(") ? part.slice(3, -1) : part));
  return query.or(parts.join(","));
}

/** What the Contact filter button says: "Any", the one filter that is on, or "No email or 1 more". */
export function contactSummary(filters: readonly ContactFilter[]): string {
  if (filters.length === 0) return "Any";
  const first = CONTACT_FILTER_LABELS[filters[0]];
  return filters.length === 1 ? first : `${first} or ${filters.length - 1} more`;
}

/** The line shown above the Contact choices. */
export const CONTACT_FILTER_HINT = "Shows companies matching any ticked choice.";
