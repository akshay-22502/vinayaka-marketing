// The "Contact" filter on the buyers and suppliers lists: which contact details a row has. Plain
// module (no server or browser APIs), so pages and unit tests share it.
//
// In the address it is ?has=email,no-phone,... Several can be picked at once and all must hold,
// so "Has email" + "Has phone" lists rows with both. "Phone" counts the Phone field or the
// Mobile / WhatsApp field. "contact" (the first pill) is a way to reach them: email or any phone.

export const CONTACT_FIELDS = ["contact", "email", "phone", "website", "person"] as const;
export type ContactField = (typeof CONTACT_FIELDS)[number];

/** A field that must be filled in ("email") or must be blank ("no-email"). */
export type ContactFilter = ContactField | `no-${ContactField}`;

/** The filters offered, in the order they show. */
export const CONTACT_FILTERS: readonly ContactFilter[] = ["contact", "email", "phone", "website", "person", "no-contact", "no-email", "no-phone"];

export const CONTACT_FILTER_LABELS: Record<ContactFilter, string> = {
  contact: "Has email or phone",
  email: "Has email",
  phone: "Has phone",
  website: "Has website",
  person: "Has contact person",
  "no-contact": "No email or phone",
  "no-email": "No email",
  "no-phone": "No phone",
  "no-website": "No website",
  "no-person": "No contact person",
};
// "No website" and "No contact person" are understood in the address but not offered as pills.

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
  website: ["website"],
  person: ["contact_person"],
};

type FilterableQuery<Q> = {
  eq: (column: string, value: string) => Q;
  neq: (column: string, value: string) => Q;
  or: (filters: string) => Q;
};

/** Narrows a Supabase query on wholesale_buyers or suppliers to rows matching every contact filter. */
export function applyContactFilters<Q extends FilterableQuery<Q>>(query: Q, filters: readonly ContactFilter[]): Q {
  let next = query;
  for (const filter of filters) {
    const missing = filter.startsWith("no-");
    const columns = COLUMNS[(missing ? filter.slice(3) : filter) as ContactField];
    if (missing) {
      for (const column of columns) next = next.eq(column, "");
    } else if (columns.length === 1) {
      next = next.neq(columns[0], "");
    } else {
      next = next.or(columns.map((column) => `${column}.neq.""`).join(","));
    }
  }
  return next;
}

/** What the Contact filter button says: "Any", the one filter that is on, or "Has email +1". */
export function contactSummary(filters: readonly ContactFilter[]): string {
  if (filters.length === 0) return "Any";
  const first = CONTACT_FILTER_LABELS[filters[0]];
  return filters.length === 1 ? first : `${first} +${filters.length - 1}`;
}
