import { z } from "zod";
import { BUYER_STATUSES } from "./buyers";
import { CAMPAIGN_AUDIENCES, CAMPAIGN_COUNTRIES, firstName, type CampaignAudience, type CampaignCountry } from "./campaigns";
import { UUID_PATTERN, paragraphs } from "./schemas";

// WhatsApp campaigns: a message to every buyer (or supplier) with a WhatsApp number. Nothing is
// sent by the server. The admin page lists each contact with a button that opens WhatsApp on the
// admin's phone (a wa.me link with the message filled in), and the admin taps Send there.
// Plain module (no server or browser APIs), so pages, actions and unit tests share it.

/** The longest campaign message (the database allows the same). */
export const WHATSAPP_MESSAGE_MAX = 3000;

/** The merge tags a WhatsApp message may use. */
export const WHATSAPP_MERGE_TAGS = [
  { tag: "{{first_name}}", meaning: 'Contact\'s first name, or "there" when we have no name' },
  { tag: "{{company}}", meaning: "Company name" },
  { tag: "{{city}}", meaning: "City (blank if unknown)" },
] as const;

/** The message a new campaign starts with. */
export const DEFAULT_WHATSAPP_MESSAGE = [
  "Hello {{first_name}},",
  "",
  "This is Akshay from TerraTechBharat, Ahmedabad. We supply geogrid, geomembrane, geotextile and geocells in bulk for roads, landfills, ponds and canals.",
  "",
  "If {{company}} has an upcoming requirement, just send me the product and quantity here and I will share our offer.",
  "",
  "Catalogue: https://www.terratechbharat.com/products",
].join("\n");

// Phone numbers -----------------------------------------------------------------------------------

/** Country calling codes, by ISO code, for the countries we have buyers and suppliers in. */
const CALLING_CODES: Record<string, string> = {
  IN: "91", AE: "971", KE: "254", NG: "234", TZ: "255", ET: "251", GH: "233", ZA: "27", EG: "20", UG: "256",
  ZM: "260", ZW: "263", MZ: "258", NA: "264", BW: "267", AO: "244", CD: "243", RW: "250", MA: "212", DZ: "213",
  CI: "225", SN: "221", CM: "237", CN: "86", SA: "966", OM: "968", QA: "974", KW: "965", BH: "973", ES: "34",
  CA: "1", US: "1", TR: "90", VN: "84", TH: "66", MY: "60", ID: "62", KR: "82", DE: "49", IT: "39", GB: "44",
  BD: "880", LK: "94", NP: "977", PK: "92", TW: "886", JP: "81", SG: "65",
};

/** Country names as written on suppliers, to ISO codes (the same list as country_code() in SQL). */
const COUNTRY_NAME_CODES: Record<string, string> = {
  india: "IN", china: "CN", uae: "AE", "united arab emirates": "AE", "saudi arabia": "SA", oman: "OM", qatar: "QA",
  kuwait: "KW", bahrain: "BH", egypt: "EG", "south africa": "ZA", kenya: "KE", nigeria: "NG", tanzania: "TZ",
  ethiopia: "ET", ghana: "GH", uganda: "UG", zambia: "ZM", zimbabwe: "ZW", mozambique: "MZ", namibia: "NA",
  botswana: "BW", angola: "AO", "dr congo": "CD", rwanda: "RW", morocco: "MA", algeria: "DZ", "cote d'ivoire": "CI",
  "côte d'ivoire": "CI", senegal: "SN", cameroon: "CM", spain: "ES", canada: "CA", turkey: "TR", türkiye: "TR",
  vietnam: "VN", thailand: "TH", malaysia: "MY", indonesia: "ID", "south korea": "KR", korea: "KR", germany: "DE",
  italy: "IT", "united states": "US", usa: "US", "united kingdom": "GB", uk: "GB", bangladesh: "BD",
  "sri lanka": "LK", nepal: "NP", pakistan: "PK", taiwan: "TW", japan: "JP", singapore: "SG",
};

/** The ISO code for a buyer's country code ("IN") or a supplier's country name ("India"), or null. */
export function isoCountry(country: string): string | null {
  const text = country.trim();
  if (/^[A-Za-z]{2}$/.test(text)) return text.toUpperCase();
  return COUNTRY_NAME_CODES[text.toLowerCase()] ?? null;
}

/**
 * The number to open WhatsApp for, as digits with the country code first ("919876543210"), or
 * null when the field has no usable number. The field is the WhatsApp number, or the mobile when
 * that is blank, and is often written loosely: "+91 73000 02046, WhatsApp 96940 91324" gives the
 * WhatsApp one; "8875014165 (sales)" in India gives 918875014165. Toll-free numbers (800...) are
 * not WhatsApp numbers and give null.
 */
export function whatsappNumber(field: string, country: string): string | null {
  let text = field.trim();
  if (text === "" || text.startsWith("[")) return null;
  // "..., WhatsApp 96940 91324": the number written after "WhatsApp" wins.
  const labelled = /whats\s*app\s*(?:no\.?|number)?\s*[:\-]?\s*(\+?[\d][\d\s\-().]{6,})/i.exec(text);
  if (labelled) text = labelled[1];
  // Several numbers: the first one.
  text = text.split(/[,;/|]|\bor\b|\band\b/i)[0] ?? "";
  text = text.replace(/\(.*?\)/g, " ").replace(/[a-z]+\.?/gi, " ").trim();

  const international = text.startsWith("+") || text.startsWith("00");
  let digits = text.replace(/\D/g, "");
  if (text.startsWith("00")) digits = digits.slice(2);
  if (!international) {
    const code = CALLING_CODES[isoCountry(country) ?? ""];
    if (!code) return null;
    if (digits.startsWith("0")) digits = digits.replace(/^0+/, "");
    else if (digits.startsWith(code) && digits.length > code.length + 8) digits = digits.slice(code.length);
    if (/^800/.test(digits)) return null;
    digits = code + digits;
  } else {
    // Toll-free after the country code: +971 800..., +27 800..., +91 1800...
    const code = Object.values(CALLING_CODES).find((value) => digits.startsWith(value));
    if (code && /^(800|1800)/.test(digits.slice(code.length))) return null;
  }
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

/** How a number shows in the admin: "+919876543210". */
export function displayNumber(digits: string): string {
  return `+${digits}`;
}

/** The link that opens WhatsApp on a phone with the message filled in. */
export function whatsappLink(digits: string, message: string): string {
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

// Messages ----------------------------------------------------------------------------------------

export type WhatsappMergeValues = { first_name: string; company: string; city: string };

export function whatsappMergeValues(member: { contact_person: string; company: string; city: string }): WhatsappMergeValues {
  return {
    first_name: firstName(member.contact_person),
    company: member.company.trim() || "your company",
    city: member.city.trim(),
  };
}

/** Fills the merge tags. Unknown tags are left as written, so a typo shows in the preview. */
export function fillWhatsappMessage(message: string, values: WhatsappMergeValues): string {
  return message.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (whole, key: string) => (key in values ? values[key as keyof WhatsappMergeValues] : whole));
}

/** Tags in a message that are not merge tags we know, such as {{frist_name}}. */
export function unknownWhatsappTags(message: string): string[] {
  const known = new Set(WHATSAPP_MERGE_TAGS.map((entry) => entry.tag.slice(2, -2)));
  const found = new Set<string>();
  for (const match of message.matchAll(/\{\{\s*([^}]*?)\s*\}\}/g)) if (!known.has(match[1])) found.add(`{{${match[1]}}}`);
  return [...found];
}

// Forms -------------------------------------------------------------------------------------------

export const whatsappCampaignSchema = z.object({
  name: z.string({ error: "Enter a name" }).trim().min(1, "Enter a name").max(120, "Name must be 120 characters or fewer"),
  audience: z.enum(CAMPAIGN_AUDIENCES, { error: "Choose who it goes to" }).default("buyers"),
  country: z
    .string()
    .trim()
    .default("")
    .refine((value) => value === "" || (CAMPAIGN_COUNTRIES as readonly string[]).includes(value), "Choose a country")
    .transform((value) => (value === "" ? null : (value as CampaignCountry))),
  supplier_country: z
    .string()
    .trim()
    .max(60, "Country must be 60 characters or fewer")
    .default("")
    .transform((value) => (value === "" ? null : value)),
  buyer_statuses: z
    .array(z.enum(BUYER_STATUSES, { error: "Choose buyer statuses from the list" }))
    .min(1, "Choose at least one buyer status"),
  buyer_type_ids: z
    .array(z.string().regex(UUID_PATTERN, "Choose buyer types from the list"))
    .max(50)
    .default([])
    .transform((ids) => [...new Set(ids.map((id) => id.toLowerCase()))]),
  message: paragraphs("Message", WHATSAPP_MESSAGE_MAX).refine((value) => value.length > 0, "Write the message"),
  notes: paragraphs("Notes", 2000),
});

export type WhatsappCampaignInput = z.output<typeof whatsappCampaignSchema>;

/** Reads the campaign form: the statuses are checkboxes, so they come as several values. */
export function whatsappCampaignFormInput(form: FormData): Record<string, unknown> {
  const audience = (form.get("audience") ?? "buyers") as CampaignAudience;
  const statuses = form.getAll("buyer_statuses");
  return {
    name: form.get("name") ?? "",
    audience,
    country: audience === "suppliers" ? "" : (form.get("country") ?? ""),
    supplier_country: audience === "suppliers" ? (form.get("supplier_country") ?? "") : "",
    buyer_statuses: audience === "suppliers" && statuses.length === 0 ? ["not_contacted"] : statuses,
    // Buyer types: none ticked means every type.
    buyer_type_ids: audience === "suppliers" ? [] : form.getAll("buyer_type_ids"),
    message: form.get("message") ?? "",
    notes: form.get("notes") ?? "",
  };
}

// Audience ----------------------------------------------------------------------------------------

export type WhatsappMember = {
  id: string;
  company: string;
  country: string;
  contact_person: string;
  city: string;
  whatsapp: string;
  mobile: string;
};

export type WhatsappReady = WhatsappMember & { number: string; text: string; link: string };

export type WhatsappAudience = {
  /** Have a usable number and have not had this campaign yet. */
  ready: WhatsappReady[];
  /** Match the campaign but have no usable WhatsApp or mobile number. */
  noNumber: WhatsappMember[];
  /** Already had this campaign. */
  done: WhatsappMember[];
};

/** Splits the contacts a campaign matches into who to message now, who has no number, and who is done. */
export function splitWhatsappAudience(members: readonly WhatsappMember[], doneIds: ReadonlySet<string>, message: string): WhatsappAudience {
  const audience: WhatsappAudience = { ready: [], noNumber: [], done: [] };
  for (const member of members) {
    if (doneIds.has(member.id)) {
      audience.done.push(member);
      continue;
    }
    const number = whatsappNumber(member.whatsapp.trim() || member.mobile, member.country);
    if (!number) {
      audience.noNumber.push(member);
      continue;
    }
    const text = fillWhatsappMessage(message, whatsappMergeValues(member));
    audience.ready.push({ ...member, number, text, link: whatsappLink(number, text) });
  }
  return audience;
}
