import { z } from "zod";
import { CONTAINER_TYPES, INCOTERMS, optionalDate, type ContainerType, type Incoterm } from "./purchases";
import { UUID_PATTERN, line, paragraphs } from "./schemas";

// Supplier quotations and comparing them (Admin > Supplier quotes). A comparison is one thing we
// asked suppliers to price; every quote in it is turned into a price per square metre in the
// comparison's currency, so offers in rupees, dollars and yuan, per roll, per m² or per kg, can be
// ranked side by side. Plain module (no server or browser APIs), so pages, actions and unit tests
// share it.

export const COMPARISON_STATUSES = ["open", "decided", "closed"] as const;
export type ComparisonStatus = (typeof COMPARISON_STATUSES)[number];
export const COMPARISON_STATUS_LABELS: Record<ComparisonStatus, string> = {
  open: "Collecting quotes",
  decided: "Supplier chosen",
  closed: "Closed",
};

/** The currencies quotes are compared in. */
export const COMPARE_CURRENCIES = ["USD", "INR", "AED"] as const;
export type CompareCurrency = (typeof COMPARE_CURRENCIES)[number];

/** The currencies a supplier can quote in. */
export const QUOTE_CURRENCIES = ["USD", "CNY", "INR", "AED", "EUR"] as const;
export type QuoteCurrency = (typeof QUOTE_CURRENCIES)[number];

export const CURRENCY_NAMES: Record<QuoteCurrency, string> = {
  USD: "US dollar (USD)",
  CNY: "Chinese yuan (CNY)",
  INR: "Indian rupee (INR)",
  AED: "UAE dirham (AED)",
  EUR: "Euro (EUR)",
};

export const QUOTE_STATUSES = ["received", "shortlisted", "accepted", "rejected"] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];
export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = {
  received: "Received",
  shortlisted: "Shortlisted",
  accepted: "Accepted",
  rejected: "Rejected",
};

export const PRICE_BASES = ["sqm", "roll", "kg", "ton"] as const;
export type QuotePriceBasis = (typeof PRICE_BASES)[number];
export const PRICE_BASIS_LABELS: Record<QuotePriceBasis, string> = {
  sqm: "per m²",
  roll: "per roll",
  kg: "per kg",
  ton: "per tonne",
};

export const MEETS_STANDARD = ["yes", "partly", "no", "unknown"] as const;
export type MeetsStandard = (typeof MEETS_STANDARD)[number];
export const MEETS_STANDARD_LABELS: Record<MeetsStandard, string> = {
  yes: "Yes",
  partly: "Partly",
  no: "No",
  unknown: "Not said",
};

export const TEST_REPORTS = ["third_party", "mill", "none", "unknown"] as const;
export type TestReport = (typeof TEST_REPORTS)[number];
export const TEST_REPORT_LABELS: Record<TestReport, string> = {
  third_party: "Third-party lab report",
  mill: "Their own test certificate",
  none: "No report",
  unknown: "Not said",
};

// List filters (?status=, ?page=) ----------------------------------------------------------

type SearchParams = Record<string, string | string[] | undefined>;
const PAGE_PATTERN = /^\d{1,6}$/;

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export type ComparisonFilters = { status: ComparisonStatus | null; page: number };

export function parseComparisonFilters(params: SearchParams): ComparisonFilters {
  const rawPage = firstValue(params.page);
  const page = rawPage !== undefined && PAGE_PATTERN.test(rawPage) ? Number(rawPage) : 0;
  const status = COMPARISON_STATUSES.find((value) => value === firstValue(params.status)) ?? null;
  return { status, page: page >= 1 ? page : 1 };
}

export function comparisonsHref(filters: Partial<ComparisonFilters>): string {
  const query = new URLSearchParams();
  if (filters.status) query.set("status", filters.status);
  if (filters.page && filters.page > 1) query.set("page", String(filters.page));
  const text = query.toString();
  return text ? `/admin/supplier-quotes?${text}` : "/admin/supplier-quotes";
}

// Form fields ------------------------------------------------------------------------------

const NUMBER_PATTERN = /^\d+(\.\d+)?$/;
const clean = (value: string) => value.replace(/[\s,]/g, "");

/** A required number typed in a form. Spaces and thousands commas are allowed. */
function decimal(required: string, max: number) {
  return z
    .string({ error: required })
    .transform(clean)
    .refine((value) => value !== "", required)
    .refine((value) => value === "" || NUMBER_PATTERN.test(value), "Enter a number, for example 12.5")
    .transform(Number)
    .refine((value) => value < max, `Enter a number below ${max.toLocaleString("en-IN")}`);
}

/** An optional number above 0: null when left empty. */
function optionalPositive(max: number, options: { allowZero?: boolean } = {}) {
  return z
    .string()
    .default("")
    .transform(clean)
    .refine((value) => value === "" || NUMBER_PATTERN.test(value), "Enter a number, for example 12.5")
    .transform((value) => (value === "" ? null : Number(value)))
    .refine((value) => value === null || (options.allowZero ? value >= 0 : value > 0), "Enter a number above 0")
    .refine((value) => value === null || value < max, `Enter a number below ${max.toLocaleString("en-IN")}`);
}

/** An optional whole number: null when left empty. */
function optionalWhole(min: number, max: number) {
  return z
    .string()
    .default("")
    .transform(clean)
    .refine((value) => value === "" || /^\d{1,9}$/.test(value), "Enter a whole number")
    .transform((value) => (value === "" ? null : Number(value)))
    .refine((value) => value === null || (value >= min && value <= max), `Enter a whole number from ${min} to ${max.toLocaleString("en-IN")}`);
}

function optionalChoice<T extends string>(allowed: readonly T[], message: string) {
  return z
    .string()
    .trim()
    .default("")
    .refine((value) => value === "" || (allowed as readonly string[]).includes(value), message)
    .transform((value) => (value === "" ? null : (value as T)));
}

const id = (message: string) => z.string({ error: message }).trim().regex(UUID_PATTERN, message);

export const comparisonSchema = z.object({
  title: z.string({ error: "Enter what is being quoted" }).trim().min(1, "Enter what is being quoted").max(200, "Title must be 200 characters or fewer"),
  product_id: z
    .string()
    .trim()
    .default("")
    .refine((value) => value === "" || UUID_PATTERN.test(value), "Choose a product from the list")
    .transform((value) => (value === "" ? null : value)),
  specification: paragraphs("What you asked for", 3000),
  standard: line("Standard", 200),
  quantity_sqm: optionalPositive(1_000_000_000),
  currency: z.enum(COMPARE_CURRENCIES, { error: "Choose the currency to compare in" }),
  usd_inr: optionalPositive(100_000_000),
  usd_cny: optionalPositive(100_000_000),
  usd_aed: optionalPositive(100_000_000),
  usd_eur: optionalPositive(100_000_000),
  status: z.enum(COMPARISON_STATUSES, { error: "Choose a status" }),
  notes: paragraphs("Notes", 5000),
});

export const NEEDS_GSM_MESSAGE = "A price per kg or per tonne needs the weight in g/m²";
export const NEEDS_ROLL_SIZE_MESSAGE = "A price per roll needs the roll width and length";

export const supplierQuoteSchema = z
  .object({
    comparison_id: id("This comparison could not be found. Reload the page."),
    supplier_id: id("Choose a supplier"),
    status: z.enum(QUOTE_STATUSES, { error: "Choose a status" }),
    quote_number: line("Quotation number", 200),
    quote_date: optionalDate,
    valid_until: optionalDate,
    product_offered: line("What they offer", 500),
    currency: z.enum(QUOTE_CURRENCIES, { error: "Choose the currency" }),
    unit_price: decimal("Enter the price", 10_000_000_000),
    price_basis: z.enum(PRICE_BASES, { error: "Choose what the price is for" }),
    roll_width_m: optionalPositive(1000),
    roll_length_m: optionalPositive(100_000),
    weight_gsm: optionalPositive(100_000),
    incoterm: optionalChoice<Incoterm>(INCOTERMS, "Choose the delivery terms"),
    delivery_place: line("Port or place", 200),
    container_type: optionalChoice<ContainerType>(CONTAINER_TYPES, "Choose a container"),
    rolls_per_container: optionalWhole(1, 100_000),
    extra_cost_per_container: optionalPositive(1_000_000_000_000, { allowZero: true }),
    extra_cost_note: line("What the extra cost is", 300),
    lead_time_days: optionalWhole(0, 1000),
    payment_terms: line("Payment terms", 300),
    minimum_order: line("Minimum order", 200),
    meets_standard: z.enum(MEETS_STANDARD, { error: "Choose an answer" }),
    test_report: z.enum(TEST_REPORTS, { error: "Choose an answer" }),
    notes: paragraphs("Notes", 5000),
  })
  .superRefine((value, ctx) => {
    if ((value.price_basis === "kg" || value.price_basis === "ton") && value.weight_gsm === null) {
      ctx.addIssue({ code: "custom", path: ["weight_gsm"], message: NEEDS_GSM_MESSAGE });
    }
    if (value.price_basis === "roll" && (value.roll_width_m === null || value.roll_length_m === null)) {
      ctx.addIssue({
        code: "custom",
        path: [value.roll_width_m === null ? "roll_width_m" : "roll_length_m"],
        message: NEEDS_ROLL_SIZE_MESSAGE,
      });
    }
  });

/** "Start a purchase" from a quote: where the goods go, the expected rate and how many rolls. */
export const startPurchaseSchema = z.object({
  quote_id: id("This quote could not be found. Reload the page."),
  destination: z.enum(["IN", "AE"], { error: "Choose which company buys" }),
  exchange_rate: decimal("Enter the exchange rate", 100_000_000).refine((value) => value > 0, "Enter a number above 0"),
  rolls: z
    .string({ error: "Enter the number of rolls" })
    .transform(clean)
    .refine((value) => /^\d{1,9}$/.test(value), "Enter a whole number")
    .transform(Number)
    .refine((value) => value >= 1 && value <= 1_000_000, "Enter a whole number from 1 to 10,00,000"),
});

// Comparing --------------------------------------------------------------------------------

export type ComparisonForRates = {
  currency: string;
  usd_inr: number | string | null;
  usd_cny: number | string | null;
  usd_aed: number | string | null;
  usd_eur: number | string | null;
};

export type QuoteForSums = {
  id: string;
  status: string;
  currency: string;
  unit_price: number | string;
  price_basis: string;
  roll_width_m: number | string | null;
  roll_length_m: number | string | null;
  weight_gsm: number | string | null;
  rolls_per_container: number | null;
  extra_cost_per_container: number | string | null;
  lead_time_days: number | null;
  valid_until: string | null;
};

const positive = (value: number | string | null | undefined): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
};

/** How much 1 US dollar is in `currency`, from the comparison's rates; null when the rate is missing. */
export function perUsd(currency: string, rates: ComparisonForRates): number | null {
  switch (currency) {
    case "USD":
      return 1;
    case "INR":
      return positive(rates.usd_inr);
    case "CNY":
      return positive(rates.usd_cny);
    case "AED":
      return positive(rates.usd_aed);
    case "EUR":
      return positive(rates.usd_eur);
    default:
      return null;
  }
}

/** An amount turned from one currency into another through the dollar rates; null when a rate is missing. */
export function convert(amount: number, from: string, to: string, rates: ComparisonForRates): number | null {
  if (from === to) return amount;
  const fromRate = perUsd(from, rates);
  const toRate = perUsd(to, rates);
  if (fromRate === null || toRate === null) return null;
  return (amount / fromRate) * toRate;
}

export type QuoteSums = {
  id: string;
  /** Square metres in one roll, or null without a roll size. */
  sqmPerRoll: number | null;
  /** The supplier's price for one m², in the quote's currency. */
  pricePerSqm: number | null;
  /** Our extra cost per m² (from the cost per container), in the quote's currency. */
  extraPerSqm: number | null;
  /** Price per m² in the comparison's currency, as quoted and with our extra costs. */
  quotedPerSqm: number | null;
  totalPerSqm: number | null;
  /** One roll and one full container at the quoted price, in the comparison's currency. */
  perRoll: number | null;
  perContainer: number | null;
  /** The comparison's quantity at the total price per m², in the comparison's currency. */
  orderValue: number | null;
  /** Things to fill in before this quote can be compared fully. */
  missing: string[];
  expired: boolean;
};

/** The sums for one quote in a comparison. `today` is YYYY-MM-DD (for expired quotes). */
export function quoteSums(quote: QuoteForSums, comparison: ComparisonForRates & { quantity_sqm?: number | string | null }, today: string): QuoteSums {
  const missing: string[] = [];
  const width = positive(quote.roll_width_m);
  const length = positive(quote.roll_length_m);
  const sqmPerRoll = width !== null && length !== null ? width * length : null;
  const gsm = positive(quote.weight_gsm);
  const price = Number(quote.unit_price) || 0;

  let pricePerSqm: number | null = null;
  switch (quote.price_basis) {
    case "sqm":
      pricePerSqm = price;
      break;
    case "roll":
      if (sqmPerRoll) pricePerSqm = price / sqmPerRoll;
      else missing.push("roll size");
      break;
    case "kg":
      if (gsm) pricePerSqm = (price * gsm) / 1000;
      else missing.push("weight in g/m²");
      break;
    case "ton":
      if (gsm) pricePerSqm = (price * gsm) / 1_000_000;
      else missing.push("weight in g/m²");
      break;
  }

  const extra = quote.extra_cost_per_container === null || quote.extra_cost_per_container === undefined || quote.extra_cost_per_container === ""
    ? null
    : Number(quote.extra_cost_per_container);
  const sqmPerContainer = sqmPerRoll !== null && quote.rolls_per_container ? sqmPerRoll * quote.rolls_per_container : null;
  let extraPerSqm: number | null = null;
  if (extra !== null && extra > 0) {
    if (sqmPerContainer) extraPerSqm = extra / sqmPerContainer;
    else missing.push(sqmPerRoll === null ? "roll size (for the extra cost)" : "rolls per container (for the extra cost)");
  }

  const target = comparison.currency;
  if (quote.currency !== target) {
    for (const code of new Set([quote.currency, target])) {
      if (perUsd(code, comparison) === null) missing.push(`USD to ${code} exchange rate`);
    }
  }
  const inTarget = (amount: number | null) => (amount === null ? null : convert(amount, quote.currency, target, comparison));

  const quotedPerSqm = inTarget(pricePerSqm);
  const totalPerSqm = quotedPerSqm === null ? null : quotedPerSqm + (inTarget(extraPerSqm) ?? 0);
  const perRoll = quotedPerSqm !== null && sqmPerRoll !== null ? quotedPerSqm * sqmPerRoll : null;
  const perContainer = quotedPerSqm !== null && sqmPerContainer !== null ? quotedPerSqm * sqmPerContainer : null;
  const quantity = positive(comparison.quantity_sqm ?? null);
  const orderValue = totalPerSqm !== null && quantity !== null ? totalPerSqm * quantity : null;

  return {
    id: quote.id,
    sqmPerRoll,
    pricePerSqm,
    extraPerSqm,
    quotedPerSqm,
    totalPerSqm,
    perRoll,
    perContainer,
    orderValue,
    missing,
    expired: quote.valid_until !== null && quote.valid_until < today,
  };
}

export type RankedQuote<Q extends QuoteForSums> = {
  quote: Q;
  sums: QuoteSums;
  /** 1 for the cheapest; null for a rejected quote or one without a comparable price. */
  rank: number | null;
  /** How much dearer than the cheapest, in percent (0 for the cheapest). */
  aboveBest: number | null;
  /** The fastest lead time among the ranked quotes. */
  fastest: boolean;
};

/**
 * The quotes of a comparison, cheapest first by total price per m² (with our extra costs). Rejected
 * quotes and quotes that cannot be priced yet come after the ranked ones, in the order given.
 */
export function rankQuotes<Q extends QuoteForSums>(
  quotes: Q[],
  comparison: ComparisonForRates & { quantity_sqm?: number | string | null },
  today: string,
): RankedQuote<Q>[] {
  const all = quotes.map((quote) => ({ quote, sums: quoteSums(quote, comparison, today) }));
  const ranked = all
    .filter((entry) => entry.quote.status !== "rejected" && entry.sums.totalPerSqm !== null)
    .sort((a, b) => (a.sums.totalPerSqm ?? 0) - (b.sums.totalPerSqm ?? 0));
  const rest = all.filter((entry) => !ranked.includes(entry));
  const best = ranked[0]?.sums.totalPerSqm ?? null;
  const leadTimes = ranked.map((entry) => entry.quote.lead_time_days).filter((days): days is number => days !== null);
  const fastest = leadTimes.length > 1 ? Math.min(...leadTimes) : null;

  return [
    ...ranked.map((entry, index) => ({
      ...entry,
      rank: index + 1,
      aboveBest: best !== null && best > 0 ? ((entry.sums.totalPerSqm ?? 0) / best - 1) * 100 : null,
      fastest: fastest !== null && entry.quote.lead_time_days === fastest,
    })),
    ...rest.map((entry) => ({ ...entry, rank: null, aboveBest: null, fastest: false })),
  ];
}

/** How a purchase line is priced from a quote: per roll stays per roll, everything else becomes per m². */
export function purchaseLineFromQuote(quote: QuoteForSums): { price_basis: "sqm" | "roll"; unit_price: number; sqm_per_roll: number } | null {
  const sums = quoteSums(quote, { currency: quote.currency, usd_inr: null, usd_cny: null, usd_aed: null, usd_eur: null }, "0000-00-00");
  if (sums.sqmPerRoll === null || sums.pricePerSqm === null) return null;
  const sqmPerRoll = Math.round(sums.sqmPerRoll * 1000) / 1000;
  if (quote.price_basis === "roll") return { price_basis: "roll", unit_price: Number(quote.unit_price), sqm_per_roll: sqmPerRoll };
  return { price_basis: "sqm", unit_price: Math.round(sums.pricePerSqm * 10_000) / 10_000, sqm_per_roll: sqmPerRoll };
}

/** The rate a purchase would start with: 1 unit of the quote's currency in rupees (India) or dirhams (UAE). */
export function suggestedRate(quoteCurrency: string, destination: "IN" | "AE", rates: ComparisonForRates): number | null {
  const local = destination === "AE" ? "AED" : "INR";
  const value = convert(1, quoteCurrency, local, rates);
  return value === null ? null : Math.round(value * 10_000) / 10_000;
}

/** Rolls needed for the comparison's quantity, rounded up; null without a quantity or roll size. */
export function rollsFor(quantitySqm: number | string | null, sqmPerRoll: number | null): number | null {
  const quantity = positive(quantitySqm);
  if (quantity === null || sqmPerRoll === null || sqmPerRoll <= 0) return null;
  return Math.ceil(quantity / sqmPerRoll - 1e-9);
}

/** A price per m² or per roll: rupees with 2 decimals, other currencies with 3 ("US$1.845"). */
export function formatUnitPrice(amount: number, currency: string): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: currency === "INR" ? 2 : 3,
  }).format(amount);
}

/** Today in India (YYYY-MM-DD), to tell which quotes have expired. */
export function todayInIndia(now: Date = new Date()): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

// Rows as the admin pages read them -------------------------------------------------------

export const COMPARISON_COLUMNS =
  "id, title, product_id, specification, standard, quantity_sqm, currency, usd_inr, usd_cny, usd_aed, usd_eur, status, notes, updated_at";

export type ComparisonRow = ComparisonForRates & {
  id: string;
  title: string;
  product_id: string | null;
  specification: string;
  standard: string;
  quantity_sqm: number | string | null;
  status: string;
  notes: string;
  updated_at: string;
};

export const QUOTE_COLUMNS =
  "id, comparison_id, supplier_id, status, quote_number, quote_date, valid_until, product_offered, currency, unit_price, price_basis, " +
  "roll_width_m, roll_length_m, weight_gsm, incoterm, delivery_place, container_type, rolls_per_container, extra_cost_per_container, " +
  "extra_cost_note, lead_time_days, payment_terms, minimum_order, meets_standard, test_report, notes, purchase_id, updated_at, " +
  "suppliers(name, country)";

export type QuoteRow = QuoteForSums & {
  comparison_id: string;
  supplier_id: string;
  quote_number: string;
  quote_date: string | null;
  product_offered: string;
  incoterm: string | null;
  delivery_place: string;
  container_type: string | null;
  extra_cost_note: string;
  payment_terms: string;
  minimum_order: string;
  meets_standard: string;
  test_report: string;
  notes: string;
  purchase_id: string | null;
  updated_at: string;
  suppliers: { name: string; country: string } | null;
};

/** "8 m × 140 m (1,120 m²)", or "" without a roll size. */
export function rollSizeText(quote: Pick<QuoteForSums, "roll_width_m" | "roll_length_m">): string {
  const width = positive(quote.roll_width_m);
  const length = positive(quote.roll_length_m);
  if (width === null || length === null) return "";
  const fmt = (value: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 }).format(value);
  return `${fmt(width)} m × ${fmt(length)} m (${fmt(width * length)} m²)`;
}

/** The delivery terms and place: "FOB Qingdao", "FOR Mundra", or "". */
export function deliveryText(quote: { incoterm: string | null; delivery_place: string }): string {
  return [quote.incoterm ?? "", quote.delivery_place].filter(Boolean).join(" ");
}
