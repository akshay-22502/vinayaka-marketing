import { z } from "zod";
import { countryName } from "@/lib/format";
import { AFRICA_COUNTRIES, BUYER_COUNTRIES, BUYER_STATUSES, type BuyerCountry, type BuyerStatus } from "./buyers";
import { UUID_PATTERN, paragraphs } from "./schemas";

// Email campaigns to wholesale buyers: form schemas, who a campaign goes to, and how a template's
// merge tags are filled in for one buyer. Plain module (no server or browser APIs), so pages,
// actions, the template editor's live preview and unit tests share it.

export const CAMPAIGN_STATUS_LABELS = { draft: "Draft", sending: "Sending", sent: "Sent" } as const;
export type CampaignStatus = keyof typeof CAMPAIGN_STATUS_LABELS;

/** The longest template HTML (the database allows the same). */
export const TEMPLATE_HTML_MAX = 200_000;

/** Where a campaign email comes from and where replies go, unless CAMPAIGN_FROM is set. */
export const DEFAULT_CAMPAIGN_FROM = "Akshay at TerraTechBharat <info@terratechbharat.com>";
export const CAMPAIGN_REPLY_TO = "info@terratechbharat.com";

/** The merge tags a template may use, with what each becomes. Shown as help next to the editor. */
export const MERGE_TAGS = [
  { tag: "{{first_name}}", meaning: 'Contact\'s first name, or "there" when we have no name' },
  { tag: "{{company}}", meaning: "Buyer's company name" },
  { tag: "{{city}}", meaning: "Buyer's city (blank if unknown)" },
  { tag: "{{country_line}}", meaning: "Buyers: one delivery sentence for their country. Suppliers: the price basis we ask for (delivered to Ahmedabad in India; FOB and CIF India/UAE ports elsewhere)" },
  { tag: "{{unsubscribe_url}}", meaning: "The buyer's own unsubscribe link (keep it in every email)" },
] as const;

/** The {{country_line}} sentence for India and the UAE. */
export const COUNTRY_LINES: Record<"IN" | "AE", string> = {
  IN: "In India we dispatch from Ahmedabad to sites across Gujarat, Rajasthan, Haryana and beyond.",
  AE: "We supply in the UAE.",
};

/** The {{country_line}} sentence for a buyer in any country we sell to. */
export function countryLine(country: string): string {
  if (country === "AE") return COUNTRY_LINES.AE;
  if ((AFRICA_COUNTRIES as readonly string[]).includes(country)) {
    return `For projects in ${countryName(country)}, we ship from India to your nearest port.`;
  }
  return COUNTRY_LINES.IN;
}

/** The price basis asked of a supplier, for {{country_line}} in supplier campaigns. */
export const SUPPLIER_COUNTRY_LINES = {
  india: "delivered to Ahmedabad, and ex-works if easier",
  abroad: "FOB your port, and CIF Mundra or Nhava Sheva (India) and Jebel Ali (UAE)",
} as const;

/** The {{country_line}} for a supplier in this country (as written on the supplier). */
export function supplierCountryLine(country: string): string {
  return country.trim().toLowerCase() === "india" ? SUPPLIER_COUNTRY_LINES.india : SUPPLIER_COUNTRY_LINES.abroad;
}

/** Who a campaign emails: wholesale buyers, or the suppliers (manufacturers) we buy from. */
export const CAMPAIGN_AUDIENCES = ["buyers", "suppliers"] as const;
export type CampaignAudience = (typeof CAMPAIGN_AUDIENCES)[number];
export const CAMPAIGN_AUDIENCE_LABELS: Record<CampaignAudience, string> = { buyers: "Wholesale buyers", suppliers: "Suppliers" };

/** How a campaign's audience reads in the admin: "Suppliers · China" or "India · Not contacted". */
export function campaignAudienceText(
  campaign: { audience?: string | null; country: string | null; supplier_country?: string | null; buyer_statuses: readonly string[] },
  statusLabels: Record<BuyerStatus, string>,
): string {
  if (campaign.audience === "suppliers") return `Suppliers · ${campaign.supplier_country || "All countries"}`;
  return `${campaignCountryLabel(campaign.country)} · ${statusesText(campaign.buyer_statuses, statusLabels)}`;
}

/**
 * Who a campaign can target: one buyer country, or "AF" for every African country at once.
 * A campaign with no country goes to buyers in every country.
 */
export const CAMPAIGN_AFRICA = "AF";
export const CAMPAIGN_COUNTRIES = [...BUYER_COUNTRIES, CAMPAIGN_AFRICA] as const;
export type CampaignCountry = BuyerCountry | typeof CAMPAIGN_AFRICA;

/** How a campaign's country reads in the admin. */
export function campaignCountryLabel(country: string | null): string {
  if (!country) return "All countries";
  if (country === CAMPAIGN_AFRICA) return "Africa (all countries)";
  return countryName(country);
}

/** The buyer countries a campaign country covers (null: every country). */
export function campaignBuyerCountries(country: string | null): readonly BuyerCountry[] | null {
  if (!country) return null;
  if (country === CAMPAIGN_AFRICA) return AFRICA_COUNTRIES;
  return (BUYER_COUNTRIES as readonly string[]).includes(country) ? [country as BuyerCountry] : [];
}

// Forms ------------------------------------------------------------------------------------------

export const templateSchema = z.object({
  name: z.string({ error: "Enter a name" }).trim().min(1, "Enter a name").max(120, "Name must be 120 characters or fewer"),
  subject: z
    .string({ error: "Enter the subject line" })
    .trim()
    .min(1, "Enter the subject line")
    .max(200, "Subject must be 200 characters or fewer"),
  html: z
    .string({ error: "Paste the email HTML" })
    .trim()
    .min(1, "Paste the email HTML")
    .max(TEMPLATE_HTML_MAX, "The HTML is too long")
    .refine((html) => html.includes("{{unsubscribe_url}}"), "Keep an {{unsubscribe_url}} link in the email, so buyers can opt out"),
});

const statusList = z
  .array(z.enum(BUYER_STATUSES, { error: "Choose buyer statuses from the list" }))
  .min(1, "Choose at least one buyer status");

export const campaignSchema = z.object({
  name: z.string({ error: "Enter a name" }).trim().min(1, "Enter a name").max(120, "Name must be 120 characters or fewer"),
  audience: z.enum(CAMPAIGN_AUDIENCES, { error: "Choose who it goes to" }).default("buyers"),
  supplier_country: z
    .string()
    .trim()
    .max(60, "Country must be 60 characters or fewer")
    .default("")
    .transform((value) => (value === "" ? null : value)),
  country: z
    .string()
    .trim()
    .default("")
    .refine((value) => value === "" || (CAMPAIGN_COUNTRIES as readonly string[]).includes(value), "Choose a country")
    .transform((value) => (value === "" ? null : (value as CampaignCountry))),
  buyer_statuses: statusList,
  follows_campaign_id: z
    .string()
    .trim()
    .default("")
    .refine((value) => value === "" || UUID_PATTERN.test(value), "Choose a campaign from the list")
    .transform((value) => (value === "" ? null : value.toLowerCase())),
  only_new: z.boolean().default(false),
  skip_replied: z.boolean().default(true),
  notes: paragraphs("Notes", 2000),
});

export type CampaignInput = z.output<typeof campaignSchema>;

/** Reads the campaign form: the statuses are checkboxes, so they come as several values. */
export function campaignFormInput(form: FormData): Record<string, unknown> {
  const audience = form.get("audience") ?? "buyers";
  const statuses = form.getAll("buyer_statuses");
  return {
    name: form.get("name") ?? "",
    audience,
    // A supplier campaign has no buyer country; buyer statuses are kept as ticked, or the default.
    country: audience === "suppliers" ? "" : (form.get("country") ?? ""),
    supplier_country: audience === "suppliers" ? (form.get("supplier_country") ?? "") : "",
    buyer_statuses: audience === "suppliers" && statuses.length === 0 ? ["not_contacted"] : statuses,
    // Targeting by the buyer logs; a supplier campaign keeps the defaults.
    follows_campaign_id: audience === "suppliers" ? "" : (form.get("follows_campaign_id") ?? ""),
    only_new: audience !== "suppliers" && form.get("only_new") === "on",
    skip_replied: audience === "suppliers" || form.get("skip_replied") === "on",
    notes: form.get("notes") ?? "",
  };
}

// Audience ---------------------------------------------------------------------------------------

export type AudienceBuyer = {
  id: string;
  company: string;
  country: string;
  status: string;
  contact_person: string;
  email: string;
  city: string;
  email_opt_out: boolean;
  unsubscribe_token: string;
};

export const AUDIENCE_COLUMNS = "id, company, country, status, contact_person, email, city, email_opt_out, unsubscribe_token";

/** The same fields for a supplier, renamed to fit AudienceBuyer (status is blank). */
export const SUPPLIER_AUDIENCE_COLUMNS =
  "id, company:name, country, contact_person, email, city, email_opt_out, unsubscribe_token";

/** A supplier row read with SUPPLIER_AUDIENCE_COLUMNS, as an audience member. */
export function supplierAsAudience(row: Omit<AudienceBuyer, "status">): AudienceBuyer {
  return { ...row, status: "" };
}

const EMAIL_PATTERN = /^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/;

/** The first usable address in a buyer's email field ("a@x.com, b@x.com" gives "a@x.com"), or null. */
export function firstEmail(field: string): string | null {
  for (const part of field.split(/[\s,;/]+/)) {
    const candidate = part.trim().replace(/^mailto:/i, "");
    if (EMAIL_PATTERN.test(candidate)) return candidate;
  }
  return null;
}

/** The columns of public.people that emailRecipients needs. */
export const RECIPIENT_PEOPLE_COLUMNS = "id, title, name, position, email, is_primary";

/** A person at a company, as far as choosing who gets a one-off email needs. */
export type RecipientPerson = { id: string; title: string; name: string; position: string; email: string; is_primary: boolean };

/** Someone a one-off template email can go to: the company's own address, or one of its people. */
export type EmailRecipient = {
  /** "company", or the person's id. */
  key: string;
  /** Who it is, e.g. "Company email" or "Mr. Ravi Shah, Purchase Manager". */
  label: string;
  email: string;
  /** Used for {{first_name}}: the person's "Title Name", or the company's contact person. */
  contactPerson: string;
};

/**
 * Everyone at a company with a usable address: the company email first, then its people (main
 * contact first, then by name). People without a valid email are left out.
 */
export function emailRecipients(company: { email: string; contact_person: string }, people: RecipientPerson[]): EmailRecipient[] {
  const recipients: EmailRecipient[] = [];
  const companyEmail = firstEmail(company.email);
  if (companyEmail) recipients.push({ key: "company", label: "Company email", email: companyEmail, contactPerson: company.contact_person });
  const sorted = [...people].sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.name.localeCompare(b.name));
  for (const person of sorted) {
    const email = firstEmail(person.email);
    if (!email) continue;
    const fullName = [person.title, person.name].filter(Boolean).join(" ");
    const label = [fullName, person.position.trim()].filter(Boolean).join(", ") + (person.is_primary ? " (main contact)" : "");
    recipients.push({ key: person.id, label, email, contactPerson: fullName });
  }
  return recipients;
}

/** At most this many people get a copy (CC) of a one-off email. */
export const MAX_CC = 5;

/**
 * The people chosen to get a copy (CC) of a one-off email, from the company's recipients: the
 * given keys in the company's order, leaving out the main recipient, unknown keys, and any
 * address that is already on the email. At most MAX_CC.
 */
export function ccRecipients(recipients: readonly EmailRecipient[], toKey: string | undefined, ccKeys: readonly string[]): EmailRecipient[] {
  const wanted = new Set(ccKeys);
  const main = recipients.find((entry) => entry.key === toKey);
  const seen = new Set(main ? [main.email.toLowerCase()] : []);
  const chosen: EmailRecipient[] = [];
  for (const entry of recipients) {
    if (!wanted.has(entry.key) || entry.key === toKey) continue;
    const address = entry.email.toLowerCase();
    if (seen.has(address)) continue;
    seen.add(address);
    chosen.push(entry);
    if (chosen.length === MAX_CC) break;
  }
  return chosen;
}

const UUID_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The ?cc= value of the buyer email page ("company" and person ids, comma separated) as keys. */
export function parseCcKeys(value: string | undefined): string[] {
  if (!value) return [];
  return [...new Set(value.split(",").map((part) => part.trim()).filter((part) => part === "company" || UUID_KEY.test(part)))].slice(0, 20);
}

export type Audience = {
  /** Will get the email. */
  ready: AudienceBuyer[];
  /** Match the campaign but have no usable email address. */
  noEmail: AudienceBuyer[];
  /** Match the campaign but unsubscribed. */
  optedOut: AudienceBuyer[];
  /** Match the campaign but already had it. */
  alreadySent: AudienceBuyer[];
  /** Had an email from us (any campaign or template) in the last 24 hours; they can get this one tomorrow. */
  emailedToday: AudienceBuyer[];
};

/** Buyers, and email addresses (lower case), that had an email from us in the last 24 hours. */
export type RecentlyEmailed = { buyerIds: ReadonlySet<string>; emails: ReadonlySet<string> };

/** At most one email per buyer, and per address, in any 24 hours (the database enforces it too). */
export const DAILY_LIMIT_MESSAGE =
  "This buyer already had an email from us in the last 24 hours. To keep within one email a day, nothing was sent. Try again tomorrow.";

/**
 * Splits the buyers that match a campaign (already filtered by country and status) into who gets
 * the email now and why the others don't. `sentBuyerIds` are buyers this campaign already reached;
 * `recent` are buyers and addresses that had any email from us in the last 24 hours.
 */
export function splitAudience(
  buyers: readonly AudienceBuyer[],
  sentBuyerIds: ReadonlySet<string>,
  recent: RecentlyEmailed = { buyerIds: new Set(), emails: new Set() },
): Audience {
  const audience: Audience = { ready: [], noEmail: [], optedOut: [], alreadySent: [], emailedToday: [] };
  for (const buyer of buyers) {
    const email = firstEmail(buyer.email);
    if (sentBuyerIds.has(buyer.id)) audience.alreadySent.push(buyer);
    else if (buyer.email_opt_out) audience.optedOut.push(buyer);
    else if (!email) audience.noEmail.push(buyer);
    else if (recent.buyerIds.has(buyer.id) || recent.emails.has(email.toLowerCase())) audience.emailedToday.push(buyer);
    else audience.ready.push(buyer);
  }
  return audience;
}

/** "Not contacted, Contacted" for a list of statuses. */
export function statusesText(statuses: readonly string[], labels: Record<BuyerStatus, string>): string {
  return statuses.map((status) => labels[status as BuyerStatus] ?? status).join(", ");
}

// Merge tags -------------------------------------------------------------------------------------

/** The first name from a contact field such as "Ram Kumar (CEO)" or "Mr. Vikas", or "there". */
export function firstName(contactPerson: string): string {
  const cleaned = contactPerson
    .replace(/\(.*?\)/g, " ")
    .replace(/\b(mr|mrs|ms|dr|shri|sri|eng|engr)\.?\s+/gi, " ")
    .trim();
  const first = cleaned.split(/[\s,/]+/)[0] ?? "";
  return /^[\p{L}][\p{L}'-]*$/u.test(first) ? first : "there";
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
}

export type MergeValues = {
  first_name: string;
  company: string;
  city: string;
  country_line: string;
  unsubscribe_url: string;
};

/** The merge values for one buyer (or, with audience "suppliers", one supplier). */
export function mergeValuesFor(
  buyer: Pick<AudienceBuyer, "contact_person" | "company" | "city" | "country" | "unsubscribe_token">,
  siteUrl: string,
  audience: CampaignAudience = "buyers",
): MergeValues {
  return {
    first_name: firstName(buyer.contact_person),
    company: buyer.company.trim() || "your company",
    city: buyer.city.trim(),
    country_line: audience === "suppliers" ? supplierCountryLine(buyer.country) : countryLine(buyer.country),
    unsubscribe_url: unsubscribeUrl(siteUrl, buyer.unsubscribe_token),
  };
}

/** Example values for previewing a template without a buyer. */
export const SAMPLE_MERGE_VALUES: MergeValues = {
  first_name: "Rahul",
  company: "Shree Infra Projects",
  city: "Ahmedabad",
  country_line: COUNTRY_LINES.IN,
  unsubscribe_url: "#unsubscribe",
};

/** The page a buyer opens from the email footer. */
export function unsubscribeUrl(siteUrl: string, token: string): string {
  return `${siteUrl}/unsubscribe?t=${encodeURIComponent(token)}`;
}

/** The address mail apps post to for one-click unsubscribe (RFC 8058). */
export function oneClickUnsubscribeUrl(siteUrl: string, token: string): string {
  return `${siteUrl}/api/unsubscribe?t=${encodeURIComponent(token)}`;
}

/**
 * Fills a template's merge tags. Values are HTML-escaped for the body (`html: true`) and left as
 * they are for the subject line. Unknown tags are left as written, so a typo shows in the preview.
 */
export function fillMergeTags(template: string, values: MergeValues, { html }: { html: boolean }): string {
  return template.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (whole, key: string) => {
    if (!(key in values)) return whole;
    const value = values[key as keyof MergeValues];
    return html ? escapeHtml(value) : value;
  });
}

/** Tags in a template that are not merge tags we know, such as {{frist_name}}. */
export function unknownMergeTags(template: string): string[] {
  const known = new Set(MERGE_TAGS.map((entry) => entry.tag.slice(2, -2)));
  const found = new Set<string>();
  for (const match of template.matchAll(/\{\{\s*([^}]*?)\s*\}\}/g)) {
    if (!known.has(match[1])) found.add(`{{${match[1]}}}`);
  }
  return [...found];
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", middot: "·", rarr: "→", sup2: "²" };

/** A plain-text version of an email for clients that don't show HTML (and for spam filters). */
export function htmlToText(html: string): string {
  return html
    .replace(/<(head|style|script|title)[\s\S]*?<\/\1>/gi, "")
    .replace(/<div[^>]*display:\s*none[\s\S]*?<\/div>/gi, "")
    .replace(/<a\s[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_whole, href: string, text: string) => {
      const label = text.replace(/<[^>]+>/g, "").trim();
      if (href.startsWith("tel:") || href.startsWith("mailto:") || label === "" || label === href) return label || href;
      return `${label} (${href.replace(/&amp;/g, "&")})`;
    })
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|tr|table|ul)>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (_whole, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&([a-z0-9]+);/gi, (whole, name: string) => ENTITIES[name.toLowerCase()] ?? whole)
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
