import { z } from "zod";
import { UUID_PATTERN, line, paragraphs } from "./schemas";

// People: the contacts at each buyer or supplier (table public.people). Plain module (no server or
// browser APIs), so pages, actions and unit tests share it.

export const PERSON_TITLES = ["Mr.", "Ms.", "Mrs.", "Miss", "Dr.", "Eng."] as const;
export type PersonTitle = (typeof PERSON_TITLES)[number];

/** Which kind of company a person works at. */
export type CompanyKind = "buyer" | "supplier";

/** The company a person belongs to, as one form value: "buyer:<uuid>" or "supplier:<uuid>". */
export type CompanyRef = { kind: CompanyKind; id: string };

export function companyValue(ref: CompanyRef): string {
  return `${ref.kind}:${ref.id}`;
}

/** Reads "buyer:<uuid>" or "supplier:<uuid>"; anything else is null. */
export function parseCompanyValue(value: unknown): CompanyRef | null {
  if (typeof value !== "string") return null;
  const match = /^(buyer|supplier):(.+)$/.exec(value.trim());
  if (!match || !UUID_PATTERN.test(match[2])) return null;
  return { kind: match[1] as CompanyKind, id: match[2].toLowerCase() };
}

/** The address of a company's own page. */
export function companyHref(ref: CompanyRef): string {
  return ref.kind === "buyer" ? `/admin/buyers/${ref.id}` : `/admin/suppliers/${ref.id}`;
}

/** The address of the "Add a person" page for a company. */
export function newPersonHref(ref: CompanyRef): string {
  return `/admin/people/new?company=${encodeURIComponent(companyValue(ref))}`;
}

/** "Mr. Nevon Naidoo": the title (if any) and the name. */
export function personName(person: { title: string; name: string }): string {
  return `${person.title} ${person.name}`.trim();
}

/** The WhatsApp number to use: the WhatsApp field, or the mobile when that is blank. */
export function personWhatsapp(person: { whatsapp: string; mobile: string }): string {
  return person.whatsapp.trim() || person.mobile.trim();
}

/** A LinkedIn address as an https link on linkedin.com, or null. "linkedin.com/in/x" gets https:// added. */
export function linkedinHref(value: string): string | null {
  const text = value.trim();
  if (text === "") return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    const host = url.hostname.toLowerCase();
    if (host !== "linkedin.com" && !host.endsWith(".linkedin.com")) return null;
    url.protocol = "https:";
    return url.href;
  } catch {
    return null;
  }
}

// Forms ------------------------------------------------------------------------------------

const titleField = z
  .string()
  .trim()
  .default("")
  .refine((value) => value === "" || (PERSON_TITLES as readonly string[]).includes(value), "Choose a title");

/** A checkbox: browsers post "on" when ticked and nothing when not. */
const checkbox = z
  .string()
  .optional()
  .transform((value) => value === "on" || value === "true");

export const personSchema = z
  .object({
    company: z.string({ error: "Choose the company" }).default(""),
    title: titleField,
    name: z.string({ error: "Enter the name" }).trim().min(1, "Enter the name").max(200, "Name must be 200 characters or fewer"),
    position: line("Position", 200),
    department: line("Department", 200),
    phone: line("Phone", 100),
    mobile: line("Mobile", 100),
    whatsapp: line("WhatsApp", 100),
    email: line("Email", 200),
    linkedin: line("LinkedIn", 300),
    address: paragraphs("Address", 500),
    notes: paragraphs("Notes", 5000),
    is_primary: checkbox,
  })
  .superRefine((value, ctx) => {
    if (parseCompanyValue(value.company) === null) ctx.addIssue({ code: "custom", path: ["company"], message: "Choose the company" });
    if (value.email !== "" && !value.email.split(/[,;\s]+/).filter(Boolean).every((part) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(part))) {
      ctx.addIssue({ code: "custom", path: ["email"], message: "Enter an email address like name@company.com" });
    }
    if (value.linkedin !== "" && linkedinHref(value.linkedin) === null) {
      ctx.addIssue({ code: "custom", path: ["linkedin"], message: "Enter a linkedin.com address" });
    }
  })
  .transform(({ company, ...rest }) => {
    const ref = parseCompanyValue(company) as CompanyRef;
    return {
      ...rest,
      title: rest.title as PersonTitle | "",
      buyer_id: ref.kind === "buyer" ? ref.id : null,
      supplier_id: ref.kind === "supplier" ? ref.id : null,
    };
  });

export type PersonInput = z.output<typeof personSchema>;

// The People list -----------------------------------------------------------------------------

const SEARCH_MAX = 100;
const PAGE_PATTERN = /^\d{1,6}$/;

export type PeopleFilters = {
  /** Part of a name, position, email or phone, or of the company name; "" for no search. */
  q: string;
  /** Only people at buyers, or only at suppliers, or "" for both. */
  kind: CompanyKind | "";
  page: number;
};

type SearchParams = Record<string, string | string[] | undefined>;

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function parsePeopleFilters(params: SearchParams): PeopleFilters {
  const rawPage = firstValue(params.page);
  const page = rawPage !== undefined && PAGE_PATTERN.test(rawPage) ? Number(rawPage) : 0;
  const kind = firstValue(params.kind);
  return {
    q: (firstValue(params.q) ?? "").trim().slice(0, SEARCH_MAX),
    kind: kind === "buyer" || kind === "supplier" ? kind : "",
    page: page >= 1 ? page : 1,
  };
}

export function peopleHref(filters: Partial<PeopleFilters>): string {
  const query = new URLSearchParams();
  if (filters.kind) query.set("kind", filters.kind);
  if (filters.q) query.set("q", filters.q);
  if (filters.page && filters.page > 1) query.set("page", String(filters.page));
  const text = query.toString();
  return text ? `/admin/people?${text}` : "/admin/people";
}

/**
 * The search text made safe for a PostgREST or=(...) filter: the characters that filter syntax
 * or a LIKE pattern gives a meaning to are turned into spaces, and runs of spaces into one.
 */
export function orFilterText(text: string): string {
  return text
    .replace(/[,()"'\\%*_]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The columns the People search looks in. */
export const PEOPLE_SEARCH_COLUMNS = ["name", "position", "department", "email", "phone", "mobile", "whatsapp"] as const;
