import { z } from "zod";
import { INCOTERMS, type Incoterm } from "./purchases";
import { UUID_PATTERN, paragraphs, parseForm, parseInput } from "./schemas";

// Price tracker (Admin > Price tracker): the rate we can offer for a product, entered daily, so the
// latest price is at hand when a buyer asks. One row is one rate, for example
//   PP Biaxial Geogrid BX3030: INR 61 per m² FOB Mundra, and USD 1.15 per m² CIF Khor Fakkan.
// The form posts the product, grade and date once and each rate's fields once per rate (rate_price,
// rate_currency, ...), so one save can add several rates for the same product and day.
// Plain module (no server or browser APIs), so pages, actions, the form and unit tests share it.

export const PRICE_CURRENCIES = ["INR", "USD", "AED", "CNY", "EUR"] as const;
export type PriceCurrency = (typeof PRICE_CURRENCIES)[number];

export const PRICE_UNITS = ["sqm", "roll", "kg", "ton"] as const;
export type PriceUnit = (typeof PRICE_UNITS)[number];
export const PRICE_UNIT_LABELS: Record<PriceUnit, string> = { sqm: "m²", roll: "roll", kg: "kg", ton: "ton" };

/** Rates one save can add. */
export const MAX_RATES_PER_SAVE = 10;

export const PRICE_RATE_COLUMNS =
  "id, rate_date, product_id, product_name, spec_model_id, grade, price, currency, unit, incoterm, port_id, place, notes, created_at";

export type PriceRateRow = {
  id: string;
  rate_date: string;
  product_id: string | null;
  product_name: string;
  spec_model_id: string | null;
  grade: string;
  price: number | string;
  currency: PriceCurrency;
  unit: PriceUnit;
  incoterm: Incoterm | null;
  port_id: string | null;
  place: string;
  notes: string;
  created_at: string;
};

// Form -------------------------------------------------------------------------------------------

const NUMBER_PATTERN = /^\d+(\.\d+)?$/;

function optionalId(message: string) {
  return z
    .string()
    .trim()
    .default("")
    .refine((value) => value === "" || UUID_PATTERN.test(value), message)
    .transform((value) => (value === "" ? null : value));
}

/** The product, grade and day, posted once. */
export const priceHeadSchema = z.object({
  rate_date: z
    .string({ error: "Enter the date" })
    .trim()
    .refine((value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value), "Enter the date"),
  product_id: z.string({ error: "Choose the product" }).trim().regex(UUID_PATTERN, "Choose the product"),
  spec_model_id: optionalId("Choose the grade again"),
  notes: paragraphs("Notes", 500),
});
export type PriceHeadInput = z.output<typeof priceHeadSchema>;

/** One rate: price, currency, unit and delivery terms. */
export const priceRateSchema = z.object({
  price: z
    .string({ error: "Enter the price" })
    .transform((value) => value.replace(/[\s,]/g, ""))
    .refine((value) => value !== "", "Enter the price")
    .refine((value) => value === "" || NUMBER_PATTERN.test(value), "Enter a number, for example 61 or 1.15")
    .refine((value) => !value.includes(".") || value.split(".")[1].length <= 4, "Use at most 4 decimals")
    .transform(Number)
    .refine((value) => value > 0, "Enter a price above 0")
    .refine((value) => value < 100_000_000, "Enter a price below 10,00,00,000"),
  currency: z.enum(PRICE_CURRENCIES, { error: "Choose the currency" }),
  unit: z.enum(PRICE_UNITS, { error: "Choose per m², roll, kg or ton" }),
  incoterm: z
    .string()
    .trim()
    .default("")
    .refine((value) => value === "" || (INCOTERMS as readonly string[]).includes(value), "Choose the delivery terms")
    .transform((value) => (value === "" ? null : (value as Incoterm))),
  port_id: optionalId("Choose the port again"),
  place: z.string().trim().max(120, "Place must be 120 characters or fewer").default(""),
});
export type PriceRateInput = z.output<typeof priceRateSchema>;

export const RATE_FIELDS = ["price", "currency", "unit", "incoterm", "port_id", "place"] as const;
export type RateField = (typeof RATE_FIELDS)[number];
export const rateFieldName = (field: RateField) => `rate_${field}`;
export const rateErrorKey = (index: number, field: string) => `rates.${index}.${field}`;

export const NO_RATES_MESSAGE = "Add at least one rate";
export const TOO_MANY_RATES_MESSAGE = `Add at most ${MAX_RATES_PER_SAVE} rates at a time`;

/** The head and each rate from the posted form; messages per field, a rate's as `rates.<n>.<field>`. */
export function parsePriceForm(
  form: FormData,
): { ok: true; head: PriceHeadInput; rates: PriceRateInput[] } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const head = parseForm(priceHeadSchema, form);
  if (!head.ok) Object.assign(errors, head.errors);

  const columns = RATE_FIELDS.map((field) => form.getAll(rateFieldName(field)).map((value) => (typeof value === "string" ? value : "")));
  const count = Math.max(0, ...columns.map((column) => column.length));
  const rates: PriceRateInput[] = [];
  if (count === 0) errors.rates = NO_RATES_MESSAGE;
  else if (count > MAX_RATES_PER_SAVE) errors.rates = TOO_MANY_RATES_MESSAGE;
  else {
    for (let index = 0; index < count; index += 1) {
      const raw = Object.fromEntries(RATE_FIELDS.map((field, column) => [field, columns[column][index] ?? ""]));
      const parsed = parseInput(priceRateSchema, raw);
      if (parsed.ok) rates.push(parsed.data);
      else for (const [field, message] of Object.entries(parsed.errors)) errors[rateErrorKey(index, field)] = message;
    }
  }
  if (Object.keys(errors).length > 0 || !head.ok) return { ok: false, errors };
  return { ok: true, head: head.data, rates };
}

// Showing rates -----------------------------------------------------------------------------------

/** "PP Biaxial Geogrid BX3030". */
export function rateProduct(rate: Pick<PriceRateRow, "product_name" | "grade">): string {
  return [rate.product_name, rate.grade].filter(Boolean).join(" ");
}

/** "61" or "1.15" or "1.1250": up to 4 decimals, Indian grouping for rupees. */
export function priceNumber(price: number | string, currency: string): string {
  const locale = currency === "INR" ? "en-IN" : "en-US";
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 0, maximumFractionDigits: 4 }).format(Number(price));
}

/** "INR 61 / m²". */
export function priceText(rate: Pick<PriceRateRow, "price" | "currency" | "unit">): string {
  return `${rate.currency} ${priceNumber(rate.price, rate.currency)} / ${PRICE_UNIT_LABELS[rate.unit] ?? rate.unit}`;
}

/** "FOB Mundra", "CIF Khor Fakkan", "Mundra", or "" when neither is set. */
export function termsText(rate: Pick<PriceRateRow, "incoterm" | "place">): string {
  return [rate.incoterm ?? "", rate.place].filter(Boolean).join(" ");
}

/** "INR 61 / m² FOB Mundra". */
export function rateText(rate: Pick<PriceRateRow, "price" | "currency" | "unit" | "incoterm" | "place">): string {
  return [priceText(rate), termsText(rate)].filter(Boolean).join(" ");
}

/**
 * Which rates are "the same rate" on different days: the same product and grade, currency, unit,
 * terms and place. The latest of each is today's rate; the one before it gives the change.
 */
export function rateKey(rate: Pick<PriceRateRow, "product_id" | "product_name" | "grade" | "currency" | "unit" | "incoterm" | "place">): string {
  return [rate.product_id ?? rate.product_name.toLowerCase(), rate.grade.toLowerCase(), rate.currency, rate.unit, rate.incoterm ?? "", rate.place.trim().toLowerCase()].join("|");
}

/** Newest first: later day, then entered later. */
export function newestFirst(a: Pick<PriceRateRow, "rate_date" | "created_at">, b: Pick<PriceRateRow, "rate_date" | "created_at">): number {
  if (a.rate_date !== b.rate_date) return a.rate_date < b.rate_date ? 1 : -1;
  return a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0;
}

export type LatestRate = {
  rate: PriceRateRow;
  /** The rate before it (an earlier entry of the same rate), if any. */
  previous: PriceRateRow | null;
  /** latest − previous, rounded to 4 decimals; null without a previous rate. */
  change: number | null;
};

const round4 = (value: number) => Math.round((value + Number.EPSILON) * 10_000) / 10_000;

/** The latest entry of each rate with its change, in product order, then currency and terms. */
export function latestRates(rows: readonly PriceRateRow[]): LatestRate[] {
  const byKey = new Map<string, PriceRateRow[]>();
  for (const row of [...rows].sort(newestFirst)) {
    const key = rateKey(row);
    const list = byKey.get(key);
    if (list) list.push(row);
    else byKey.set(key, [row]);
  }
  const latest: LatestRate[] = [];
  for (const list of byKey.values()) {
    const [rate, previous = null] = list;
    latest.push({ rate, previous, change: previous ? round4(Number(rate.price) - Number(previous.price)) : null });
  }
  return latest.sort(
    (a, b) =>
      rateProduct(a.rate).localeCompare(rateProduct(b.rate), "en", { numeric: true }) ||
      a.rate.currency.localeCompare(b.rate.currency) ||
      termsText(a.rate).localeCompare(termsText(b.rate)),
  );
}

/** "+2", "−1.5" or "No change". */
export function changeText(change: number, currency: string): string {
  if (change === 0) return "No change";
  return `${change > 0 ? "+" : "−"}${priceNumber(Math.abs(change), currency)}`;
}

/** Whole days from `isoDate` to `today` (both `YYYY-MM-DD`). */
export function daysBetween(isoDate: string, today: string): number {
  return Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${isoDate}T00:00:00Z`)) / 86_400_000);
}

/** "Today", "Yesterday", "3 days ago" (a date ahead of today reads "Today"). */
export function ageText(isoDate: string, today: string): string {
  const days = daysBetween(isoDate, today);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  return `${days} days ago`;
}

/**
 * The latest rates as a message to paste into WhatsApp or an email, one block per product:
 *
 *   Rates for 21 Dec 2026
 *
 *   PP Biaxial Geogrid BX3030
 *   - INR 61 / m² FOB Mundra
 *   - USD 1.15 / m² CIF Khor Fakkan
 *
 * A rate from an earlier day says which day.
 */
export function ratesMessage(latest: readonly LatestRate[], today: string, formatDate: (iso: string) => string): string {
  const blocks = new Map<string, string[]>();
  for (const { rate } of latest) {
    const title = rateProduct(rate);
    const old = rate.rate_date !== today ? ` (rate of ${formatDate(rate.rate_date)})` : "";
    const lines = blocks.get(title) ?? [];
    lines.push(`- ${rateText(rate)}${old}`);
    blocks.set(title, lines);
  }
  const parts = [`Rates for ${formatDate(today)}`];
  for (const [title, lines] of blocks) parts.push([title, ...lines].join("\n"));
  return parts.join("\n\n");
}
