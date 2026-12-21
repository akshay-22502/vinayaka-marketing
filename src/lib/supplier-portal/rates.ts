import { z } from "zod";
import { INCOTERMS, type Incoterm } from "@/lib/admin/purchases";
import { PRICE_CURRENCIES, PRICE_UNITS, PRICE_UNIT_LABELS, priceNumber, type PriceCurrency, type PriceUnit } from "@/lib/admin/prices";
import { UUID_PATTERN, paragraphs } from "@/lib/admin/schemas";

// Supplier portal prices: the products a supplier offers us (picked by the admin) and every price
// they enter for them. The newest price of a product is its current price; the older ones are its
// history (nothing is ever changed or deleted). Plain module (no server or browser APIs), so pages,
// actions, forms and unit tests share it.

export const SUPPLIER_PRODUCT_COLUMNS = "id, supplier_id, product_id, product_name, spec_model_id, grade, notes, active, created_at, updated_at";

export type SupplierProductRow = {
  id: string;
  supplier_id: string;
  product_id: string | null;
  product_name: string;
  spec_model_id: string | null;
  grade: string;
  notes: string;
  active: boolean;
  created_at: string;
  updated_at: string;
};

export const SUPPLIER_RATE_COLUMNS =
  "id, supplier_product_id, supplier_id, price, currency, unit, incoterm, place, min_order, lead_time, notes, entered_by_kind, entered_by_name, created_at";

export type SupplierRateRow = {
  id: string;
  supplier_product_id: string;
  supplier_id: string;
  price: number | string;
  currency: PriceCurrency;
  unit: PriceUnit;
  incoterm: Incoterm | null;
  place: string;
  min_order: string;
  lead_time: string;
  notes: string;
  entered_by_kind: "supplier" | "admin";
  entered_by_name: string;
  created_at: string;
};

// Form -------------------------------------------------------------------------------------------

const NUMBER_PATTERN = /^\d+(\.\d+)?$/;

/** A new price for one of the supplier's products. */
export const supplierRateSchema = z.object({
  supplier_product_id: z.string({ error: "Reload the page and try again" }).trim().regex(UUID_PATTERN, "Reload the page and try again"),
  price: z
    .string({ error: "Enter the price" })
    .transform((value) => value.replace(/[\s,]/g, ""))
    .refine((value) => value !== "", "Enter the price")
    .refine((value) => value === "" || NUMBER_PATTERN.test(value), "Enter a number, for example 61 or 1.15")
    .refine((value) => !value.includes(".") || value.split(".")[1].length <= 4, "Use at most 4 decimals")
    .transform(Number)
    .refine((value) => value > 0, "Enter a price above 0")
    .refine((value) => value < 100_000_000, "Enter a price below 100,000,000"),
  currency: z.enum(PRICE_CURRENCIES, { error: "Choose the currency" }),
  unit: z.enum(PRICE_UNITS, { error: "Choose per m², roll, kg or ton" }),
  incoterm: z
    .string()
    .trim()
    .default("")
    .refine((value) => value === "" || (INCOTERMS as readonly string[]).includes(value), "Choose the delivery terms")
    .transform((value) => (value === "" ? null : (value as Incoterm))),
  place: z.string().trim().max(120, "Place must be 120 characters or fewer").default(""),
  min_order: z.string().trim().max(120, "Minimum order must be 120 characters or fewer").default(""),
  lead_time: z.string().trim().max(120, "Lead time must be 120 characters or fewer").default(""),
  notes: paragraphs("Notes", 500),
});
export type SupplierRateInput = z.output<typeof supplierRateSchema>;

/**
 * Adding a product to a supplier (admin). The product and grade come from one list: `item` is
 * "<product id>" (any grade) or "<product id>:<grade id>".
 */
export const supplierProductSchema = z.object({
  supplier_id: z.string().trim().regex(UUID_PATTERN, "Reload the page and try again"),
  item: z
    .string({ error: "Choose the product" })
    .trim()
    .refine((value) => {
      const [product, grade, ...rest] = value.split(":");
      return rest.length === 0 && UUID_PATTERN.test(product ?? "") && (grade === undefined || UUID_PATTERN.test(grade));
    }, "Choose the product")
    .transform((value) => {
      const [product, grade] = value.split(":");
      return { product_id: product, spec_model_id: grade ?? null };
    }),
  notes: paragraphs("Note for the supplier", 500),
});
export type SupplierProductInput = z.output<typeof supplierProductSchema>;

// Showing prices ------------------------------------------------------------------------------------

/** "PP Biaxial Geogrid BX3030". */
export function supplierProductName(product: Pick<SupplierProductRow, "product_name" | "grade">): string {
  return [product.product_name, product.grade].filter(Boolean).join(" ");
}

/** "USD 1.15 / m²". */
export function supplierPriceText(rate: Pick<SupplierRateRow, "price" | "currency" | "unit">): string {
  return `${rate.currency} ${priceNumber(rate.price, rate.currency)} / ${PRICE_UNIT_LABELS[rate.unit] ?? rate.unit}`;
}

/** "FOB Qingdao · min 1 x 40ft · 15 days", or "" when none is set. */
export function supplierTermsText(rate: Pick<SupplierRateRow, "incoterm" | "place" | "min_order" | "lead_time">): string {
  const terms = [rate.incoterm ?? "", rate.place].filter(Boolean).join(" ");
  return [terms, rate.min_order ? `Min. order ${rate.min_order}` : "", rate.lead_time ? `Lead time ${rate.lead_time}` : ""].filter(Boolean).join(" · ");
}

/** "Ms. Li (supplier)" or "Akshay (TerraTechBharat)". */
export function enteredByText(rate: Pick<SupplierRateRow, "entered_by_kind" | "entered_by_name">): string {
  const who = rate.entered_by_name || (rate.entered_by_kind === "admin" ? "Admin" : "Supplier");
  return rate.entered_by_kind === "admin" ? `${who} (TerraTechBharat)` : who;
}

/** Rates grouped by product, newest first within each product. */
export function ratesByProduct(rates: readonly SupplierRateRow[]): Map<string, SupplierRateRow[]> {
  const byProduct = new Map<string, SupplierRateRow[]>();
  for (const rate of [...rates].sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0))) {
    const list = byProduct.get(rate.supplier_product_id);
    if (list) list.push(rate);
    else byProduct.set(rate.supplier_product_id, [rate]);
  }
  return byProduct;
}

const round4 = (value: number) => Math.round((value + Number.EPSILON) * 10_000) / 10_000;

/**
 * The change from the previous price, when both are in the same currency and unit (otherwise they
 * cannot be compared and the change is null).
 */
export function priceChange(latest: SupplierRateRow, previous: SupplierRateRow | undefined): number | null {
  if (!previous || previous.currency !== latest.currency || previous.unit !== latest.unit) return null;
  return round4(Number(latest.price) - Number(previous.price));
}

/** Whole days from a timestamp to now (0 = today or in the future). */
export function daysSince(timestamp: string, now: Date = new Date()): number {
  const ms = now.getTime() - new Date(timestamp).getTime();
  return ms <= 0 ? 0 : Math.floor(ms / 86_400_000);
}

/** "Today", "Yesterday", "5 days ago". */
export function ageInWords(timestamp: string, now: Date = new Date()): string {
  const days = daysSince(timestamp, now);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return `${days} days ago`;
}

/** A price older than this many days is shown as out of date. */
export const STALE_AFTER_DAYS = 30;

// History -------------------------------------------------------------------------------------------

export const SUPPLIER_EVENT_ACTIONS = [
  "access_given",
  "access_removed",
  "access_restored",
  "invite_sent",
  "signed_in",
  "product_added",
  "product_removed",
  "product_restored",
  "product_note_changed",
] as const;
export type SupplierEventAction = (typeof SUPPLIER_EVENT_ACTIONS)[number];

export const SUPPLIER_EVENT_LABELS: Record<SupplierEventAction, string> = {
  access_given: "Login given",
  access_removed: "Login removed",
  access_restored: "Login given back",
  invite_sent: "Invite emailed",
  signed_in: "Signed in",
  product_added: "Product added",
  product_removed: "Product removed",
  product_restored: "Product added back",
  product_note_changed: "Product note changed",
};

export const SUPPLIER_EVENT_COLUMNS = "id, supplier_id, action, detail, member_id, supplier_product_id, actor_kind, actor_name, created_at";

export type SupplierEventRow = {
  id: string;
  supplier_id: string;
  action: SupplierEventAction;
  detail: string;
  member_id: string | null;
  supplier_product_id: string | null;
  actor_kind: "supplier" | "admin";
  actor_name: string;
  created_at: string;
};

export type HistoryEntry =
  | { kind: "rate"; at: string; rate: SupplierRateRow; previous: SupplierRateRow | undefined }
  | { kind: "event"; at: string; event: SupplierEventRow };

/** Prices and other events in one list, newest first. Each price carries the one before it. */
export function historyTimeline(rates: readonly SupplierRateRow[], events: readonly SupplierEventRow[]): HistoryEntry[] {
  const byProduct = ratesByProduct(rates);
  const entries: HistoryEntry[] = [];
  for (const list of byProduct.values()) {
    list.forEach((rate, index) => entries.push({ kind: "rate", at: rate.created_at, rate, previous: list[index + 1] }));
  }
  for (const event of events) entries.push({ kind: "event", at: event.created_at, event });
  return entries.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

/**
 * The "Product" list of the add-product form: each product (any grade), then each of its grades.
 * Values are "<product id>" or "<product id>:<grade id>".
 */
export function productItems(
  products: readonly { id: string; name: string }[],
  grades: readonly { id: string; product_id: string; code: string }[],
): { value: string; label: string }[] {
  const items: { value: string; label: string }[] = [];
  for (const product of products) {
    const own = grades.filter((grade) => grade.product_id === product.id);
    items.push({ value: product.id, label: own.length > 0 ? `${product.name} (all grades)` : product.name });
    for (const grade of own) items.push({ value: `${product.id}:${grade.id}`, label: `${product.name} ${grade.code}` });
  }
  return items;
}
