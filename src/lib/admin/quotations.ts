import { z } from "zod";
import { INCOTERMS, optionalDate, type Incoterm } from "./purchases";
import { UUID_PATTERN, line, paragraphs, parseForm, parseInput } from "./schemas";

// Quotations we send to buyers (Admin > Quote maker): one product for one company, an amount in
// square metres at a price per square metre, payment terms and the other terms. The admin page
// downloads it as a PDF (see src/lib/quotation-pdf). Plain module (no server or browser APIs), so
// pages, the PDF, the form and unit tests share it.

export const QUOTATION_STATUSES = ["draft", "sent", "accepted", "lost"] as const;
export type QuotationStatus = (typeof QUOTATION_STATUSES)[number];
export const QUOTATION_STATUS_LABELS: Record<QuotationStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  accepted: "Accepted",
  lost: "Lost",
};

export const QUOTATION_CURRENCIES = ["INR", "USD", "AED"] as const;
export type QuotationCurrency = (typeof QUOTATION_CURRENCIES)[number];
export const QUOTATION_CURRENCY_NAMES: Record<QuotationCurrency, string> = {
  INR: "Indian rupee (INR)",
  USD: "US dollar (USD)",
  AED: "UAE dirham (AED)",
};

/** Ready-made payment terms offered while typing (any other text can be typed too). */
export const PAYMENT_TERM_SUGGESTIONS = [
  "100% advance at the time of order",
  "100% advance before dispatch",
  "50% advance, 50% before dispatch",
  "30% advance, 70% before dispatch",
  "30% advance, 70% against copy of bill of lading",
  "100% irrevocable letter of credit at sight",
  "100% against delivery",
  "30 days credit from date of invoice",
];

export const DELIVERY_TERM_SUGGESTIONS = [
  "Ex-works Ahmedabad",
  "Delivered to site (freight included)",
  "Unloading at site by the buyer",
  "Customs clearance at destination by the buyer",
];

export const INCOTERM_LABELS: Record<Incoterm, string> = {
  EXW: "EXW: ex-works, buyer collects",
  FOB: "FOB: free on board at the port of loading",
  CFR: "CFR: cost and freight to the port of discharge",
  CIF: "CIF: cost, insurance and freight to the port of discharge",
  DAP: "DAP: delivered at place",
  DDP: "DDP: delivered duty paid",
  FOR: "FOR: free on road, delivered to a named place (India)",
};

/**
 * "CIF Mombasa, Kenya": the Incoterm with the place it names. FOB and EXW name where the goods
 * leave (the port of loading); CFR, CIF, DAP and DDP name where they arrive (the port of discharge).
 * Empty without an Incoterm; the bare Incoterm when the place is not known.
 */
export function incotermText(quote: { incoterm: string | null; port_of_loading: string; port_of_discharge: string }): string {
  if (!quote.incoterm) return "";
  const place = quote.incoterm === "FOB" || quote.incoterm === "EXW" ? quote.port_of_loading : ["CFR", "CIF", "DAP", "DDP"].includes(quote.incoterm) ? quote.port_of_discharge : "";
  return [quote.incoterm, place].filter(Boolean).join(" ");
}

/** The terms a new quotation starts with; they can be changed on every quotation. */
export const DEFAULT_TERMS = [
  "Prices are per square metre for the quantity above. A different quantity may change the price.",
  "Taxes, freight and insurance are extra unless they are shown in this quotation.",
  "Material is supplied in full rolls, so the area delivered may differ slightly from the area ordered. The invoice is for the area delivered.",
  "Delivery time starts once the purchase order and the advance payment (if any) are received.",
  "This quotation is subject to our written order confirmation.",
].join("\n");

/** Days a new quotation is valid for. */
export const DEFAULT_VALID_DAYS = 7;

// Dates --------------------------------------------------------------------------------------

/** Today's date in India (UTC+5:30, no daylight saving) as `YYYY-MM-DD`. */
export function todayInIndia(now: Date = new Date()): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

/** `YYYY-MM-DD` plus a number of days. */
export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// Form fields --------------------------------------------------------------------------------

const NUMBER_PATTERN = /^\d+(\.\d+)?$/;
const clean = (value: string) => value.replace(/[\s,]/g, "");

function decimal(required: string, max: number, options: { positive?: boolean; places?: number } = {}) {
  return z
    .string({ error: required })
    .transform(clean)
    .refine((value) => value !== "", required)
    .refine((value) => value === "" || NUMBER_PATTERN.test(value), "Enter a number, for example 12.5")
    .refine((value) => options.places === undefined || !value.includes(".") || value.split(".")[1].length <= options.places, `Use at most ${options.places} decimals`)
    .transform(Number)
    .refine((value) => value < max, `Enter a number below ${max.toLocaleString("en-IN")}`)
    .refine((value) => !options.positive || value > 0, "Enter a number above 0");
}

function optionalId(message: string) {
  return z
    .string()
    .trim()
    .default("")
    .refine((value) => value === "" || UUID_PATTERN.test(value), message)
    .transform((value) => (value === "" ? null : value));
}

function requiredDate(message: string) {
  return z
    .string({ error: message })
    .trim()
    .refine((value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value), message);
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const quotationSchema = z
  .object({
    quote_date: requiredDate("Enter the quotation date"),
    valid_until: optionalDate,
    status: z.enum(QUOTATION_STATUSES, { error: "Choose a status" }),

    buyer_id: optionalId("Choose the company again from the list"),
    company: z.string({ error: "Enter the company" }).trim().min(1, "Enter the company").max(200, "Company must be 200 characters or fewer"),
    contact_person: line("Contact person", 200),
    email: line("Email", 254).refine((value) => value === "" || EMAIL_PATTERN.test(value), "Enter a valid email address"),
    phone: line("Phone", 100),
    address: paragraphs("Address", 500),

    currency: z.enum(QUOTATION_CURRENCIES, { error: "Choose the currency" }),
    tax_percent: z
      .string()
      .default("")
      .transform(clean)
      .refine((value) => value === "" || NUMBER_PATTERN.test(value), "Enter a number, for example 18")
      .transform((value) => (value === "" ? null : Number(value)))
      .refine((value) => value === null || value <= 100, "Enter a number from 0 to 100"),

    payment_terms: z.string({ error: "Enter the payment terms" }).trim().min(1, "Enter the payment terms").max(300, "Payment terms must be 300 characters or fewer"),
    incoterm: z
      .string()
      .trim()
      .default("")
      .refine((value) => value === "" || (INCOTERMS as readonly string[]).includes(value), "Choose the Incoterm")
      .transform((value) => (value === "" ? null : (value as Incoterm))),
    port_of_loading_id: optionalId("Choose the port of loading again"),
    port_of_discharge_id: optionalId("Choose the port of discharge again"),
    delivery_terms: line("Other delivery terms", 300),
    production_time: line("Production time", 200),
    delivery_time: line("Delivery time", 200),
    terms: paragraphs("Terms", 4000),
    notes: paragraphs("Notes", 5000),
  })
  .superRefine((value, ctx) => {
    if (value.valid_until && value.valid_until < value.quote_date) {
      ctx.addIssue({ code: "custom", path: ["valid_until"], message: "Valid until must be on or after the quotation date" });
    }
  });

export type QuotationInput = z.output<typeof quotationSchema>;

/** The most product lines one quotation can have. */
export const MAX_QUOTATION_ITEMS = 30;

/** Container sizes a line can be shipped in (optional). */
export const CONTAINER_TYPES = ["20ft", "40ft", "40ft HC"] as const;
export type ContainerType = (typeof CONTAINER_TYPES)[number];
export const CONTAINER_TYPE_LABELS: Record<ContainerType, string> = {
  "20ft": "20 ft container",
  "40ft": "40 ft container",
  "40ft HC": "40 ft high cube container",
};

/** An optional number field: "" is null, anything else must be a number like `decimal`. */
function optionalDecimal(max: number, options: { positive?: boolean; places?: number; whole?: boolean } = {}) {
  return z
    .string()
    .default("")
    .transform(clean)
    .refine((value) => value === "" || NUMBER_PATTERN.test(value), options.whole ? "Enter a whole number, for example 2" : "Enter a number, for example 12.5")
    .refine((value) => !options.whole || !value.includes("."), "Enter a whole number, for example 2")
    .refine((value) => options.places === undefined || !value.includes(".") || value.split(".")[1].length <= options.places, `Use at most ${options.places} decimals`)
    .transform((value) => (value === "" ? null : Number(value)))
    .refine((value) => value === null || value < max, `Enter a number below ${max.toLocaleString("en-IN")}`)
    .refine((value) => value === null || !options.positive || value > 0, "Enter a number above 0");
}

/** Total m² of a line shipped in containers: containers × m² per container, rounded to 2 decimals. */
export function containerTotalSqm(containers: number, sqmPerContainer: number): number {
  return round2(containers * sqmPerContainer);
}

/** A line's product, grade, size and price. Its quantity is read by quotationItemQuantitySchema. */
export const quotationItemSchema = z.object({
  product_id: z.string({ error: "Choose the product" }).trim().regex(UUID_PATTERN, "Choose the product"),
  spec_model_id: optionalId("Choose the grade again"),
  specification: paragraphs("Size and details", 1000),
  container_type: z
    .string()
    .trim()
    .default("")
    .refine((value) => value === "" || (CONTAINER_TYPES as readonly string[]).includes(value), "Choose the container size")
    .transform((value) => (value === "" ? null : (value as ContainerType))),
  price_per_sqm: decimal("Enter the price per m²", 10_000_000, { places: 4 }),
});

const typedQuantity = decimal("Enter how many m²", 1_000_000_000, { positive: true, places: 2 });

/**
 * A line's quantity: with containers and m² per container both filled in, the total m² is
 * containers × m² per container (whatever m² was posted); with neither, the m² typed in. Checked
 * apart from the rest of the line, so its messages show together with the others.
 */
export const quotationItemQuantitySchema = z
  .object({
    containers: optionalDecimal(10_000, { positive: true, whole: true }),
    sqm_per_container: optionalDecimal(100_000_000, { positive: true, places: 2 }),
    quantity_sqm: z.string().default(""),
  })
  .transform((value, ctx) => {
    const { containers, sqm_per_container } = value;
    if (containers !== null && sqm_per_container !== null) {
      const total = containerTotalSqm(containers, sqm_per_container);
      if (total >= 1_000_000_000) ctx.addIssue({ code: "custom", path: ["containers"], message: "The total m² must be below 1,00,00,00,000" });
      return { containers, sqm_per_container, quantity_sqm: total };
    }
    if (containers !== null) ctx.addIssue({ code: "custom", path: ["sqm_per_container"], message: "Enter the m² in each container" });
    else if (sqm_per_container !== null) ctx.addIssue({ code: "custom", path: ["containers"], message: "Enter how many containers" });
    else {
      const typed = typedQuantity.safeParse(value.quantity_sqm);
      if (typed.success) return { containers, sqm_per_container, quantity_sqm: typed.data };
      ctx.addIssue({ code: "custom", path: ["quantity_sqm"], message: typed.error.issues[0]?.message ?? "Enter how many m²" });
    }
    return { containers, sqm_per_container, quantity_sqm: 0 };
  });

export type QuotationItemInput = z.output<typeof quotationItemSchema> & z.output<typeof quotationItemQuantitySchema>;

/** The form's field for one line's value: `item_quantity_sqm` and so on, posted once per line, in order. */
export const ITEM_FIELDS = ["product_id", "spec_model_id", "specification", "container_type", "containers", "sqm_per_container", "quantity_sqm", "price_per_sqm"] as const;
export const itemFieldName = (field: (typeof ITEM_FIELDS)[number]) => `item_${field}`;
/** Where a message for one line's field is returned: `items.2.quantity_sqm`. */
export const itemErrorKey = (index: number, field: string) => `items.${index}.${field}`;

export const NO_ITEMS_MESSAGE = "Add at least one product";
export const TOO_MANY_ITEMS_MESSAGE = `A quotation can have at most ${MAX_QUOTATION_ITEMS} products`;

/**
 * The quotation and its product lines from the posted form. Each line's fields are posted once per
 * line under the same name (item_product_id, item_quantity_sqm, ...), so the n-th values make the
 * n-th line. Messages come back per field, a line's as `items.<n>.<field>`.
 */
export function parseQuotationForm(
  form: FormData,
): { ok: true; quote: QuotationInput; items: QuotationItemInput[] } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const head = parseForm(quotationSchema, form);
  if (!head.ok) Object.assign(errors, head.errors);

  const columns = ITEM_FIELDS.map((field) => form.getAll(itemFieldName(field)).map((value) => (typeof value === "string" ? value : "")));
  const count = Math.max(0, ...columns.map((column) => column.length));
  const items: QuotationItemInput[] = [];
  if (count === 0) errors.items = NO_ITEMS_MESSAGE;
  else if (count > MAX_QUOTATION_ITEMS) errors.items = TOO_MANY_ITEMS_MESSAGE;
  else {
    for (let index = 0; index < count; index += 1) {
      const raw = Object.fromEntries(ITEM_FIELDS.map((field, column) => [field, columns[column][index] ?? ""]));
      const details = parseInput(quotationItemSchema, raw);
      const quantity = parseInput(quotationItemQuantitySchema, raw);
      if (details.ok && quantity.ok) items.push({ ...details.data, ...quantity.data });
      for (const parsed of [details, quantity]) {
        if (!parsed.ok) for (const [field, message] of Object.entries(parsed.errors)) errors[itemErrorKey(index, field)] = message;
      }
    }
  }
  if (Object.keys(errors).length > 0 || !head.ok) return { ok: false, errors };
  return { ok: true, quote: head.data, items };
}

// Sums ---------------------------------------------------------------------------------------

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export type QuotationSums = { amount: number; tax: number | null; total: number };

/** One line's amount (m² × price per m²), rounded to 2 decimals. */
export function lineAmount(line: { quantity_sqm: number | string; price_per_sqm: number | string }): number {
  return round2(Number(line.quantity_sqm) * Number(line.price_per_sqm));
}

/** The lines' amounts added up, tax when a rate is given, and the total, each rounded to 2 decimals. */
export function quotationSums(
  lines: { quantity_sqm: number | string; price_per_sqm: number | string }[],
  taxPercent: number | string | null,
): QuotationSums {
  const amount = round2(lines.reduce((sum, line) => sum + lineAmount(line), 0));
  const rate = taxPercent === null || taxPercent === "" ? null : Number(taxPercent);
  const tax = rate === null || !Number.isFinite(rate) ? null : round2((amount * rate) / 100);
  return { amount, tax, total: round2(amount + (tax ?? 0)) };
}

/** "GST 18%" in rupees, "VAT 5%" otherwise. */
export function taxLabel(currency: string, percent: number | string): string {
  const name = currency === "INR" ? "GST" : "VAT";
  return `${name} ${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(Number(percent))}%`;
}

/** A sum of money with its currency code and digits grouped the local way: "INR 2,45,000.00", "USD 97,104.00". */
export function moneyText(amount: number, currency: string, fractionDigits = 2): string {
  const locale = currency === "INR" ? "en-IN" : "en-US";
  const digits = new Intl.NumberFormat(locale, { minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits }).format(amount);
  return `${currency} ${digits}`;
}

/** A unit price: at least 2 decimals, up to 4 when the price has them ("45.50", "1.445"). */
export function unitPriceText(price: number, currency: string): string {
  const locale = currency === "INR" ? "en-IN" : "en-US";
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(price);
}

/** A quantity of square metres: "12,500" or "1,250.5" (Indian grouping for rupees). */
export function quantityText(value: number, currency: string): string {
  const locale = currency === "INR" ? "en-IN" : "en-US";
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
}

// Amount in words ----------------------------------------------------------------------------

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

/** 0..999 in words ("" for 0). */
function belowThousand(value: number): string {
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  const parts: string[] = [];
  if (hundreds) parts.push(`${ONES[hundreds]} Hundred`);
  if (rest) parts.push(rest < 20 ? ONES[rest] : [TENS[Math.floor(rest / 10)], ONES[rest % 10]].filter(Boolean).join("-"));
  return parts.join(" ");
}

/** A whole number in words, the Indian way (thousand, lakh, crore). */
function indianWords(value: number): string {
  if (value === 0) return "Zero";
  const crore = Math.floor(value / 10_000_000);
  const lakh = Math.floor((value % 10_000_000) / 100_000);
  const thousand = Math.floor((value % 100_000) / 1000);
  const rest = value % 1000;
  const parts: string[] = [];
  if (crore) parts.push(`${crore >= 1000 ? indianWords(crore) : belowThousand(crore)} Crore`);
  if (lakh) parts.push(`${belowThousand(lakh)} Lakh`);
  if (thousand) parts.push(`${belowThousand(thousand)} Thousand`);
  if (rest) parts.push(belowThousand(rest));
  return parts.join(" ");
}

/** A whole number in words, the international way (thousand, million, billion). */
function internationalWords(value: number): string {
  if (value === 0) return "Zero";
  const scales = ["", "Thousand", "Million", "Billion", "Trillion"];
  const parts: string[] = [];
  let remaining = value;
  for (let scale = 0; remaining > 0 && scale < scales.length; scale += 1) {
    const chunk = remaining % 1000;
    if (chunk) parts.unshift([belowThousand(chunk), scales[scale]].filter(Boolean).join(" "));
    remaining = Math.floor(remaining / 1000);
  }
  return parts.join(" ");
}

const MONEY_WORDS: Record<QuotationCurrency, { major: string; minor: string }> = {
  INR: { major: "Rupees", minor: "Paise" },
  USD: { major: "US Dollars", minor: "Cents" },
  AED: { major: "UAE Dirhams", minor: "Fils" },
};

/** "Rupees Two Lakh Forty-Five Thousand Only", "US Dollars Ninety-Seven Thousand ... and Fifty Cents Only". */
export function amountInWords(amount: number, currency: string): string {
  const words = MONEY_WORDS[currency as QuotationCurrency];
  if (!words || !Number.isFinite(amount) || amount < 0) return "";
  const cents = Math.round(amount * 100);
  const whole = Math.floor(cents / 100);
  const minor = cents % 100;
  const toWords = currency === "INR" ? indianWords : internationalWords;
  const main = `${words.major} ${toWords(whole)}`;
  return minor ? `${main} and ${belowThousand(minor)} ${words.minor} Only` : `${main} Only`;
}

// List filters (?status=, ?page=) -------------------------------------------------------------

type SearchParams = Record<string, string | string[] | undefined>;

export type QuotationFilters = { status: QuotationStatus | null; page: number };

export function parseQuotationFilters(params: SearchParams): QuotationFilters {
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const rawPage = first(params.page);
  const page = rawPage !== undefined && /^\d{1,6}$/.test(rawPage) ? Number(rawPage) : 0;
  const status = QUOTATION_STATUSES.find((value) => value === first(params.status)) ?? null;
  return { status, page: page >= 1 ? page : 1 };
}

export function quotationsHref(filters: Partial<QuotationFilters>): string {
  const query = new URLSearchParams();
  if (filters.status) query.set("status", filters.status);
  if (filters.page && filters.page > 1) query.set("page", String(filters.page));
  const text = query.toString();
  return text ? `/admin/quotations?${text}` : "/admin/quotations";
}

// Rows as the admin pages read them -----------------------------------------------------------

export const QUOTATION_COLUMNS =
  "id, quote_number, quote_date, valid_until, status, buyer_id, company, contact_person, email, phone, address, " +
  "currency, tax_percent, " +
  "payment_terms, incoterm, port_of_loading_id, port_of_loading, port_of_discharge_id, port_of_discharge, delivery_terms, " +
  "production_time, delivery_time, terms, notes, created_at, updated_at";

export type QuotationRow = {
  id: string;
  quote_number: string;
  quote_date: string;
  valid_until: string | null;
  status: QuotationStatus;
  buyer_id: string | null;
  company: string;
  contact_person: string;
  email: string;
  phone: string;
  address: string;
  currency: QuotationCurrency;
  tax_percent: number | string | null;
  payment_terms: string;
  incoterm: Incoterm | null;
  port_of_loading_id: string | null;
  port_of_loading: string;
  port_of_discharge_id: string | null;
  port_of_discharge: string;
  delivery_terms: string;
  production_time: string;
  delivery_time: string;
  terms: string;
  notes: string;
  created_at: string;
  updated_at: string;
};

export const QUOTATION_ITEM_COLUMNS =
  "id, quotation_id, sort_order, product_id, product_name, spec_model_id, grade, specification, container_type, containers, sqm_per_container, quantity_sqm, price_per_sqm";

export type QuotationItemRow = {
  id: string;
  quotation_id: string;
  sort_order: number;
  product_id: string | null;
  product_name: string;
  spec_model_id: string | null;
  grade: string;
  specification: string;
  /** Set when the line is counted in containers (null on older lines and lines typed in m²). */
  container_type: ContainerType | null;
  containers: number | null;
  sqm_per_container: number | string | null;
  quantity_sqm: number | string;
  price_per_sqm: number | string;
};

/** "2 × 40 ft HC containers, 4,500 m² each" ("2 containers, ..." without a size): how a line counted in containers is made up, or "". */
export function containerText(
  item: { container_type: string | null; containers: number | string | null; sqm_per_container: number | string | null },
  currency: string,
): string {
  if (item.containers === null || item.sqm_per_container === null) return "";
  const count = Number(item.containers);
  const size = item.container_type ? `${item.container_type.replace("ft", " ft")} ` : "";
  const noun = count === 1 ? "container" : "containers";
  return `${size ? `${count} × ${size}` : `${count} `}${noun}, ${quantityText(Number(item.sqm_per_container), currency)} m² each`;
}

/** "HDPE Geomembrane 1.5 mm": a line's product with its grade. */
export function itemTitle(item: { product_name: string; grade: string }): string {
  return [item.product_name, item.grade].filter(Boolean).join(" - ");
}

/** The file name of a quotation's PDF: "TTB-QT-261207-01 Acme Infra.pdf" (safe characters only). */
export function quotationFileName(quote: { quote_number: string; company: string }): string {
  const company = quote.company
    .normalize("NFKD")
    .replace(/[^\w .&-]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  return `${quote.quote_number}${company ? ` ${company}` : ""}.pdf`;
}

/** Splits the terms text into numbered lines, leaving out blank lines and any "1." the admin typed. */
export function termLines(terms: string): string[] {
  return terms
    .split(/\r?\n/)
    .map((entry) => entry.replace(/^\s*(\d+[.)]|[-*•])\s*/, "").trim())
    .filter(Boolean);
}
