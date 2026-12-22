import { z } from "zod";
import { parseLogFilter, type LogFilter } from "./buyer-logs";
import { contactFiltersParam, parseContactFilters, type ContactFilter } from "./contact-filters";
import { UUID_PATTERN, line, paragraphs } from "./schemas";

// The wholesale buyers list in the admin: statuses, the list's query parameters and the form
// schemas. Plain module (no server or browser APIs), so pages, actions and unit tests share it.

/** Where a buyer is on the way to becoming a customer, in the order a buyer usually moves. */
export const BUYER_STATUSES = ["not_contacted", "contacted", "in_discussion", "quoted", "onboarded", "not_interested"] as const;
export type BuyerStatus = (typeof BUYER_STATUSES)[number];

export const BUYER_STATUS_LABELS: Record<BuyerStatus, string> = {
  not_contacted: "Not contacted",
  contacted: "Contacted",
  in_discussion: "In discussion",
  quoted: "Quote sent",
  onboarded: "Onboarded",
  not_interested: "Not interested",
};

export const BUYER_PRIORITIES = ["high", "medium", "low"] as const;
export type BuyerPriority = (typeof BUYER_PRIORITIES)[number];

export const BUYER_PRIORITY_LABELS: Record<BuyerPriority, string> = { high: "High", medium: "Medium", low: "Low" };

/** The Priority filter: "" any buyer, "none" buyers without a priority, or one priority. */
export type PriorityFilter = "" | "none" | BuyerPriority;

/** The columns the list can be sorted by (?sort=), each with its own order; see buyer-sort.ts. */
export const BUYER_SORTS = ["company", "country", "type", "priority", "status"] as const;
export type BuyerSort = (typeof BUYER_SORTS)[number];
export type SortDirection = "asc" | "desc";

/**
 * The countries a buyer can be in: India, the UAE and the African markets we sell into.
 * The website itself (quote form, projects) still only knows India and the UAE.
 */
export const AFRICA_COUNTRIES = [
  "KE", "NG", "TZ", "ET", "GH", "ZA", "EG", "UG",
  "ZM", "ZW", "MZ", "NA", "BW", "AO", "CD", "RW", "MA", "DZ", "CI", "SN", "CM",
] as const;
export const BUYER_COUNTRIES = ["IN", "AE", ...AFRICA_COUNTRIES] as const;
export type BuyerCountry = (typeof BUYER_COUNTRIES)[number];

// The Country filter (?country=): several countries can be ticked at once, and a buyer in any of
// them is shown. "AF" in the address stands for every African country, as campaigns use it.

/** The address's short word for every African country at once. */
export const ALL_AFRICA = "AF";

function isAfrican(country: BuyerCountry): boolean {
  return (AFRICA_COUNTRIES as readonly string[]).includes(country);
}

/** The ticked countries in the address: "KE,NG", "IN,AF", or repeated ?country= values. Unknown ones are dropped. */
export function parseBuyerCountries(value: string | string[] | undefined): BuyerCountry[] {
  const words = (Array.isArray(value) ? value : [value ?? ""]).flatMap((text) => text.split(",")).map((word) => word.trim().toUpperCase());
  const picked = new Set<string>();
  for (const word of words) {
    if (word === ALL_AFRICA) AFRICA_COUNTRIES.forEach((country) => picked.add(country));
    else picked.add(word);
  }
  return BUYER_COUNTRIES.filter((country) => picked.has(country));
}

/** True when every African country is ticked. */
export function hasAllAfrica(countries: readonly BuyerCountry[]): boolean {
  return AFRICA_COUNTRIES.every((country) => countries.includes(country));
}

/** The countries for the address, with "AF" in place of the whole list of African countries. */
export function buyerCountriesParam(countries: readonly BuyerCountry[]): string {
  const ordered = BUYER_COUNTRIES.filter((country) => countries.includes(country));
  if (!hasAllAfrica(ordered)) return ordered.join(",");
  return [...ordered.filter((country) => !isAfrican(country)), ALL_AFRICA].join(",");
}

/** The countries after tapping one: it is unticked if it was ticked, otherwise ticked. */
export function toggleBuyerCountry(countries: readonly BuyerCountry[], country: BuyerCountry): BuyerCountry[] {
  if (countries.includes(country)) return countries.filter((other) => other !== country);
  return BUYER_COUNTRIES.filter((other) => other === country || countries.includes(other));
}

/** "All Africa" ticks every African country, or unticks them all when they are all ticked already. India and the UAE stay as they were. */
export function toggleAllAfrica(countries: readonly BuyerCountry[]): BuyerCountry[] {
  if (hasAllAfrica(countries)) return countries.filter((country) => !isAfrican(country));
  return BUYER_COUNTRIES.filter((country) => isAfrican(country) || countries.includes(country));
}

/** The ticked countries by name, with "All Africa" for the whole of Africa: ["India", "All Africa"]. */
export function buyerCountryNames(countries: readonly BuyerCountry[], name: (country: string) => string): string[] {
  if (!hasAllAfrica(countries)) return countries.map(name);
  return [...countries.filter((country) => !isAfrican(country)).map(name), "All Africa"];
}

/** What the Country button says: "All", "Kenya", "India, All Africa" or "Kenya, Nigeria +2". */
export function buyerCountryLabel(countries: readonly BuyerCountry[], name: (country: string) => string): string {
  const names = buyerCountryNames(countries, name);
  if (names.length === 0) return "All";
  if (names.length <= 2) return names.join(", ");
  return `${names.slice(0, 2).join(", ")} +${names.length - 2}`;
}

/** How a buyer was reached, recorded on an update. A plain note has none. */
export const CONTACT_METHODS = ["call", "whatsapp", "email", "meeting"] as const;
export type ContactMethod = (typeof CONTACT_METHODS)[number];

export const CONTACT_METHOD_LABELS: Record<ContactMethod, string> = {
  call: "Phone call",
  whatsapp: "WhatsApp",
  email: "Email",
  meeting: "Meeting",
};

/** Past tense for the list and the notes: "Called 7 Dec 2026". */
export const CONTACT_METHOD_DONE: Record<ContactMethod, string> = {
  call: "Called",
  whatsapp: "WhatsApped",
  email: "Emailed by hand",
  meeting: "Met",
};

export function isContactMethod(value: unknown): value is ContactMethod {
  return typeof value === "string" && (CONTACT_METHODS as readonly string[]).includes(value);
}

/** The longest note (the form's maxlength and the schema's limit). */
export const BUYER_NOTE_MAX = 5000;
/** The longest search text; anything after it is ignored. */
const SEARCH_MAX = 100;

/** The longest city name in a filter; longer values are not a city we have. */
const CITY_MAX = 100;

// Scam companies ---------------------------------------------------------------------------

/** The Scam filter of Admin > Buyers and Suppliers (?scam=): every company, scams hidden, or only scams. */
export const SCAM_FILTERS = ["hide", "only"] as const;
export type ScamFilter = "" | (typeof SCAM_FILTERS)[number];

export const SCAM_FILTER_LABELS: Record<ScamFilter, string> = { "": "All companies", hide: "Hide scam companies", only: "Only scam companies" };

/** What the Scam filter button says: "All", "Hidden" or "Only scams". */
export const SCAM_FILTER_SUMMARY: Record<ScamFilter, string> = { "": "All", hide: "Hidden", only: "Only scams" };

/** The Google Maps filter: "" every buyer, "has" buyers with a Google Maps link, "none" buyers without one. */
export const MAPS_FILTERS = ["has", "none"] as const;
export type MapsFilter = "" | (typeof MAPS_FILTERS)[number];

export const MAPS_FILTER_LABELS: Record<MapsFilter, string> = { "": "All buyers", has: "Has a Google Maps link", none: "No Google Maps link" };

/** What the Google Maps filter button says. */
export const MAPS_FILTER_SUMMARY: Record<MapsFilter, string> = { "": "All", has: "Has map link", none: "No map link" };

export function parseMapsFilter(value: string | string[] | undefined): MapsFilter {
  const text = Array.isArray(value) ? value[0] : value;
  return (MAPS_FILTERS as readonly string[]).includes(text ?? "") ? (text as MapsFilter) : "";
}

export function parseScamFilter(value: string | string[] | undefined): ScamFilter {
  const text = Array.isArray(value) ? value[0] : value;
  return (SCAM_FILTERS as readonly string[]).includes(text ?? "") ? (text as ScamFilter) : "";
}

/** The WhatsApp number to message: the WhatsApp field, or the mobile number when it is blank. */
export function companyWhatsapp(company: { whatsapp: string; mobile: string }): string {
  return company.whatsapp.trim() || company.mobile.trim();
}

/** A checkbox: browsers post "on" when ticked and nothing when not. */
const checkbox = z
  .string()
  .optional()
  .transform((value) => value === "on" || value === "true");

/** The WhatsApp and "Scam company" fields, shared by the buyer and supplier forms. */
export const whatsappAndScamFields = {
  whatsapp: line("WhatsApp", 100),
  is_scam: checkbox,
  scam_reason: paragraphs("Why it is a scam", 1000),
};

// List filters and sort (?country=, ?city=, ?status=, ?q=, ?priority=, ?sort=, ?dir=, ?page=) ----------------------------------

export type BuyerFilters = {
  /** The ticked countries (a buyer in any of them is shown), or none for every country. */
  country: BuyerCountry[];
  /** A city exactly as stored on buyers, or "" for every city. */
  city: string;
  status: BuyerStatus | null;
  /** Part of a company name, or "" for no search. */
  q: string;
  /**
   * Which campaign emails a buyer has had: "" for any buyer, "none" for buyers never emailed by a
   * campaign, "any" for buyers sent at least one, or a campaign id for buyers sent that campaign.
   */
  campaign: string;
  /** Which contact details a buyer must have (or lack); see contact-filters.ts. */
  has: ContactFilter[];
  /** Email log: "" any buyer, "none" nothing logged, "any" something logged, or the latest entry's status. */
  emailLog: LogFilter;
  /** Call log, the same way. The old ?called=yes|no still works (as "any" and "none"). */
  callLog: LogFilter;
  /** Campaign log: how far the buyer got with campaign emails ("none": no campaign yet). */
  campaignLog: LogFilter;
  /** Scam companies: "" shows every buyer, "hide" leaves them out, "only" shows just them. */
  scam: ScamFilter;
  /** Google Maps link: "" any buyer, "has" buyers with one, "none" buyers without one. */
  maps: MapsFilter;
  /** A buyer type id, "none" for buyers without a type, or "" for any type. */
  type: string;
  priority: PriorityFilter;
  /** The column the list is sorted by, and which way. Company A to Z unless the address says otherwise. */
  sort: BuyerSort;
  dir: SortDirection;
  page: number;
};

const CAMPAIGN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function typeFilter(value: string | undefined): string {
  const text = (value ?? "").trim();
  if (text === "none") return text;
  return CAMPAIGN_ID_PATTERN.test(text) ? text.toLowerCase() : "";
}

function campaignFilter(value: string | undefined): string {
  const text = (value ?? "").trim();
  if (text === "none" || text === "any") return text;
  return CAMPAIGN_ID_PATTERN.test(text) ? text.toLowerCase() : "";
}

type SearchParams = Record<string, string | string[] | undefined>;

const PAGE_PATTERN = /^\d{1,6}$/;

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function oneOf<T extends string>(allowed: readonly T[], value: string | undefined): T | null {
  return allowed.find((candidate) => candidate === value) ?? null;
}

/** The Calls filter before the call log: ?called=yes (any call) and ?called=no (never called). */
function legacyCalled(value: string | undefined): LogFilter {
  return value === "yes" ? "any" : value === "no" ? "none" : "";
}

/** The filters in the address of the list. Unknown or malformed values fall back to "no filter" and page 1. */
export function parseBuyerFilters(params: SearchParams): BuyerFilters {
  const rawPage = firstValue(params.page);
  const page = rawPage !== undefined && PAGE_PATTERN.test(rawPage) ? Number(rawPage) : 0;
  return {
    country: parseBuyerCountries(params.country),
    city: (firstValue(params.city) ?? "").trim().slice(0, CITY_MAX),
    status: oneOf(BUYER_STATUSES, firstValue(params.status)),
    q: (firstValue(params.q) ?? "").trim().slice(0, SEARCH_MAX),
    campaign: campaignFilter(firstValue(params.campaign)),
    has: parseContactFilters(params.has),
    emailLog: parseLogFilter("email", params.email_log),
    callLog: parseLogFilter("call", params.call_log) || legacyCalled(firstValue(params.called)),
    campaignLog: parseLogFilter("campaign", params.campaign_log),
    scam: parseScamFilter(params.scam),
    maps: parseMapsFilter(params.maps),
    type: typeFilter(firstValue(params.type)),
    priority: firstValue(params.priority) === "none" ? "none" : (oneOf(BUYER_PRIORITIES, firstValue(params.priority)) ?? ""),
    sort: oneOf(BUYER_SORTS, firstValue(params.sort)) ?? "company",
    dir: firstValue(params.dir) === "desc" ? "desc" : "asc",
    page: page >= 1 ? page : 1,
  };
}

/** The countries ticked when Buyers is opened from the menu (Akshay, 2026-12-22): the UAE is the market being worked now. */
const OPENING_COUNTRIES: readonly BuyerCountry[] = ["AE"];

/**
 * The filters of the page as it is opened. An address with nothing in it starts on the opening
 * countries; any filter in the address, or country=all, is taken as it is. `allowed` is the
 * countries a team member may see (null: every country), who never starts on a list they can't see.
 */
export function openingBuyerFilters(params: SearchParams, allowed: readonly string[] | null): BuyerFilters {
  const filters = parseBuyerFilters(params);
  if (Object.values(params).some((value) => value !== undefined)) return filters;
  return { ...filters, country: OPENING_COUNTRIES.filter((country) => allowed === null || allowed.includes(country)) };
}

/** The address of the list with these filters. Left-out filters and page 1 are not written; no filter at all is country=all. */
export function buyersHref(filters: Partial<BuyerFilters>): string {
  const query = new URLSearchParams();
  if (filters.country && filters.country.length > 0) query.set("country", buyerCountriesParam(filters.country));
  if (filters.city) query.set("city", filters.city);
  if (filters.status) query.set("status", filters.status);
  if (filters.q) query.set("q", filters.q);
  if (filters.campaign) query.set("campaign", filters.campaign);
  if (filters.has && filters.has.length > 0) query.set("has", contactFiltersParam(filters.has));
  if (filters.emailLog) query.set("email_log", filters.emailLog);
  if (filters.callLog) query.set("call_log", filters.callLog);
  if (filters.campaignLog) query.set("campaign_log", filters.campaignLog);
  if (filters.scam) query.set("scam", filters.scam);
  if (filters.maps) query.set("maps", filters.maps);
  if (filters.type) query.set("type", filters.type);
  if (filters.priority) query.set("priority", filters.priority);
  if (filters.sort && filters.sort !== "company") query.set("sort", filters.sort);
  if (filters.dir === "desc") query.set("dir", "desc");
  if (filters.page && filters.page > 1) query.set("page", String(filters.page));
  const text = query.toString();
  return `/admin/buyers?${text || "country=all"}`;
}

/** A campaign email a buyer was sent, for the list and the buyer page. */
export type SentCampaign = {
  campaign_id: string;
  name: string;
  sent_at: string | null;
  /** Whether the email carried open and click tracking, and how far it got. */
  tracked?: boolean;
  opened_at?: string | null;
  clicked_at?: string | null;
};

/**
 * Each buyer's sent campaign emails, newest first, from the recipients log joined to campaign
 * names. Campaigns no longer in the list show as "Deleted campaign".
 */
export function sentCampaignsByBuyer(
  recipients: readonly {
    buyer_id: string | null;
    campaign_id: string;
    sent_at: string | null;
    tracked?: boolean;
    opened_at?: string | null;
    clicked_at?: string | null;
  }[],
  names: ReadonlyMap<string, string>,
): Map<string, SentCampaign[]> {
  const byBuyer = new Map<string, SentCampaign[]>();
  for (const row of recipients) {
    if (!row.buyer_id) continue;
    const list = byBuyer.get(row.buyer_id) ?? [];
    if (!list.some((sent) => sent.campaign_id === row.campaign_id)) {
      list.push({
        campaign_id: row.campaign_id,
        name: names.get(row.campaign_id) ?? "Deleted campaign",
        sent_at: row.sent_at,
        tracked: row.tracked ?? false,
        opened_at: row.opened_at ?? null,
        clicked_at: row.clicked_at ?? null,
      });
    }
    byBuyer.set(row.buyer_id, list);
  }
  for (const list of byBuyer.values()) list.sort((a, b) => (b.sent_at ?? "").localeCompare(a.sent_at ?? ""));
  return byBuyer;
}

/**
 * The distinct cities of these buyer rows, A to Z, without blanks. Feeds the City filter, which is
 * narrowed to the chosen country by the query that loads the rows.
 */
export function distinctCities(rows: readonly { city: string | null }[]): string[] {
  const seen = new Map<string, string>();
  for (const row of rows) {
    const city = (row.city ?? "").trim();
    if (city !== "" && !seen.has(city.toLowerCase())) seen.set(city.toLowerCase(), city);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
}

/** Where a buyer is, for the list and the buyer page: "Deira, Dubai, UAE". */
export function buyerPlace(parts: { location: string; city: string; state: string }, country: string): string {
  const out: string[] = [];
  for (const part of [parts.location, parts.city, parts.state, country]) {
    const text = part.trim();
    if (text !== "" && !out.some((existing) => existing.toLowerCase() === text.toLowerCase())) out.push(text);
  }
  return out.join(", ");
}

/** A search text as an ILIKE pattern that matches it anywhere: %, _ and \ match only themselves. */
export function containsPattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
}

/** The website as an https link, or null. "example.com" becomes "https://example.com"; other schemes are not links. */
export function websiteHref(website: string): string | null {
  const text = website.trim();
  if (text === "") return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.hostname.includes(".") ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * A link to the buyer's Google Maps listing, or null. Only an https address on Google's own maps
 * (google.com/maps, maps.google.com, maps.app.goo.gl or goo.gl/maps) is linked.
 */
export function googleMapsHref(url: string | null | undefined): string | null {
  const text = (url ?? "").trim();
  if (text === "") return null;
  try {
    const parsed = new URL(text);
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    const onMaps =
      ((host === "google.com" || host === "www.google.com") && parsed.pathname.startsWith("/maps")) ||
      host === "maps.google.com" ||
      host === "maps.app.goo.gl" ||
      (host === "goo.gl" && parsed.pathname.startsWith("/maps"));
    return onMaps ? parsed.href : null;
  } catch {
    return null;
  }
}

/** Two phone numbers are the same when their digits are (spaces, dashes and a leading 0 aside). */
export function samePhone(a: string | null | undefined, b: string | null | undefined): boolean {
  const digits = (value: string | null | undefined) => (value ?? "").replace(/\D/g, "").replace(/^0+/, "");
  const left = digits(a);
  const right = digits(b);
  if (left === "" || right === "") return false;
  if (left === right) return true;
  // One may carry the country code and the other not: compare the ends, when long enough to be a number.
  const [shorter, longer] = left.length < right.length ? [left, right] : [right, left];
  return shorter.length >= 7 && longer.endsWith(shorter);
}

// Forms ------------------------------------------------------------------------------------

const optionalPriority = z
  .string()
  .trim()
  .default("")
  .refine((value) => value === "" || (BUYER_PRIORITIES as readonly string[]).includes(value), "Choose a priority")
  .transform((value) => (value === "" ? null : (value as BuyerPriority)));

const statusField = z.enum(BUYER_STATUSES, { error: "Choose a status" });

/** The Type picked from Admin > Buyer types, or null for none. */
const optionalBuyerType = z
  .string()
  .trim()
  .default("")
  .refine((value) => value === "" || UUID_PATTERN.test(value), "Choose a type from the list")
  .transform((value) => (value === "" ? null : value.toLowerCase()));

// Buyer types (Admin > Buyer types) ---------------------------------------------------------

/** A type a buyer can have: Trader, Contractor, or any the admin adds. */
export type BuyerTypeRow = { id: string; name: string; sort_order: number };

export const BUYER_TYPE_NAME_TAKEN_MESSAGE = "There is already a type with this name";

/** A new or renamed buyer type. */
export const buyerTypeSchema = z.object({
  name: line("Name", 80).refine((value) => value !== "", "Enter a name"),
  sort_order: z
    .string()
    .default("")
    .transform((value) => value.replace(/[\s,]/g, ""))
    .refine((value) => value === "" || /^-?\d{1,6}$/.test(value), "Enter a whole number, for example 10")
    .transform((value) => (value === "" ? 0 : Number(value))),
});

const buyerFields = {
  company: z.string({ error: "Enter the company name" }).trim().min(1, "Enter the company name").max(200, "Company must be 200 characters or fewer"),
  country: z.enum(BUYER_COUNTRIES, { error: "Choose a country" }),
  buyer_type_id: optionalBuyerType,
  buyer_type: line("Description", 120),
  interested_in: paragraphs("What they would buy", 1000),
  city: line("City", 100),
  state: line("State / emirate", 100),
  location: line("Area / address", 200),
  phone: line("Phone", 100),
  mobile: line("Mobile", 100),
  ...whatsappAndScamFields,
  email: line("Email", 200),
  website: line("Website", 300),
  priority: optionalPriority,
  source: line("Source", 300),
  // Also kept up to date by the buyer in the portal (Company page).
  legal_name: line("Registered name", 300),
  tax_id: line("Tax number", 60),
  billing_address: paragraphs("Billing address", 1000),
};

/** A new buyer: the details and the status to start at. */
export const newBuyerSchema = z.object({ ...buyerFields, status: statusField });

/** An existing buyer's details. The status changes through a note (see buyerNoteSchema), so the log records it. */
export const buyerSchema = z.object(buyerFields);

export const NOTE_EMPTY_MESSAGE = "Write a note or choose a new status";

/**
 * An update about a buyer: a note, how they were contacted (call, WhatsApp...), a new status, or any mix.
 * Called as addBuyerNote(buyerId, { status, currentStatus, method, body }), where `status` is the status
 * chosen in the form; it is stored on the note only when it differs from `currentStatus` (the buyer's
 * status when the page was loaded). The company status only changes when chosen here: calls, emails and
 * campaigns have their own logs (see buyer-logs.ts) and never move it.
 */
export const buyerNoteSchema = z
  .object({
    status: statusField,
    currentStatus: z.string().default(""),
    method: z
      .string()
      .trim()
      .default("")
      .refine((value) => value === "" || isContactMethod(value), "Choose how you contacted them"),
    body: paragraphs("Note", BUYER_NOTE_MAX),
  })
  .transform((value) => {
    const method = value.method === "" ? null : (value.method as ContactMethod);
    const status: BuyerStatus | null = value.status === value.currentStatus ? null : value.status;
    return { body: value.body, status, method };
  })
  .superRefine((value, ctx) => {
    if (value.body === "" && value.status === null && value.method === null) ctx.addIssue({ code: "custom", path: ["body"], message: NOTE_EMPTY_MESSAGE });
  });

export type BuyerNoteInput = z.output<typeof buyerNoteSchema>;

/**
 * A changed note (the Edit button on a note). Called as updateBuyerNote(noteId, { status, currentStatus,
 * method, body }), where `status` is the status the note records ("" for none) and `currentStatus` is
 * the buyer's status when the page was loaded.
 */
export const buyerNoteEditSchema = z
  .object({
    status: z
      .string()
      .default("")
      .refine((value) => value === "" || (BUYER_STATUSES as readonly string[]).includes(value), "Choose a status"),
    currentStatus: z.string().default(""),
    method: z
      .string()
      .trim()
      .default("")
      .refine((value) => value === "" || isContactMethod(value), "Choose how you contacted them"),
    body: paragraphs("Note", BUYER_NOTE_MAX),
  })
  .transform((value) => {
    const method = value.method === "" ? null : (value.method as ContactMethod);
    const status: BuyerStatus | null = value.status === "" ? null : (value.status as BuyerStatus);
    return { body: value.body, status, method };
  })
  .superRefine((value, ctx) => {
    if (value.body === "" && value.status === null && value.method === null) ctx.addIssue({ code: "custom", path: ["body"], message: NOTE_EMPTY_MESSAGE });
  });
