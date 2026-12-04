import { beforeEach, describe, expect, it, vi } from "vitest";
import { SUPPLIER_HAS_QUOTES_MESSAGE, fromPgError } from "@/lib/admin/action-result";
import { parseForm } from "@/lib/admin/schemas";
import {
  NEEDS_GSM_MESSAGE,
  NEEDS_ROLL_SIZE_MESSAGE,
  comparisonSchema,
  comparisonsHref,
  convert,
  parseComparisonFilters,
  purchaseLineFromQuote,
  quoteSums,
  rankQuotes,
  rollSizeText,
  rollsFor,
  suggestedRate,
  supplierQuoteSchema,
  todayInIndia,
  type QuoteForSums,
} from "@/lib/admin/supplier-quotes";
import { createFakeSupabase, type Outcome, type Query } from "../support/fake-supabase";

// Supplier quotes: turning quotes into a price per m² in one currency, the ranking, the form
// schemas and the Server Actions against a fake Supabase client.

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));
const requireAdmin = vi.fn();
vi.mock("@/lib/admin/require-admin", () => ({ requireAdmin: () => requireAdmin() }));

const { saveComparison, saveSupplierQuote, deleteSupplierQuote, startPurchaseFromQuote } = await import(
  "@/app/admin/(protected)/supplier-quotes/actions"
);

const COMPARISON_ID = "4f9c6a5b-2b1e-4a7f-9c65-9e0d1b2a3f54";
const QUOTE_ID = "5a0d7b6c-3c2f-4b8a-8d76-0f1e2c3b4a65";
const SUPPLIER_ID = "0b5f2c1e-8d7a-4c3b-9e21-5a6f7d8c9b10";
const PURCHASE_ID = "1c6f3d2e-9e8b-4d4c-8f32-6b7a8e9d0c21";

const rates = { currency: "USD", usd_inr: 85, usd_cny: 7.2, usd_aed: 3.6725, usd_eur: null, quantity_sqm: 112000 };

function quote(overrides: Partial<QuoteForSums> = {}): QuoteForSums {
  return {
    id: "q",
    status: "received",
    currency: "USD",
    unit_price: 1.5,
    price_basis: "sqm",
    roll_width_m: 8,
    roll_length_m: 140,
    weight_gsm: null,
    rolls_per_container: null,
    extra_cost_per_container: null,
    lead_time_days: null,
    valid_until: null,
    ...overrides,
  };
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
}

function fakeSupabase(answer: (query: Query) => Outcome) {
  const fake = createFakeSupabase({ answer });
  requireAdmin.mockResolvedValue({ userId: "admin-1", supabase: fake.supabase });
  return fake;
}

beforeEach(() => {
  revalidatePath.mockReset();
  requireAdmin.mockReset();
});

describe("price per m² in one currency", () => {
  it("turns per roll, per kg and per tonne prices into per m², and other currencies through the dollar", () => {
    expect(quoteSums(quote({ price_basis: "roll", unit_price: 1680 }), rates, "2026-12-04").totalPerSqm).toBeCloseTo(1.5);
    expect(quoteSums(quote({ price_basis: "kg", unit_price: 1.2, weight_gsm: 1410 }), rates, "2026-12-04").totalPerSqm).toBeCloseTo(1.692);
    expect(quoteSums(quote({ price_basis: "ton", unit_price: 1200, weight_gsm: 1410 }), rates, "2026-12-04").totalPerSqm).toBeCloseTo(1.692);
    // ₹127.50 a m² at 85 rupees to the dollar.
    expect(quoteSums(quote({ currency: "INR", unit_price: 127.5 }), rates, "2026-12-04").totalPerSqm).toBeCloseTo(1.5);
    // ¥10.8 a m² shown in rupees: 10.8 / 7.2 × 85.
    expect(quoteSums(quote({ currency: "CNY", unit_price: 10.8 }), { ...rates, currency: "INR" }, "2026-12-04").totalPerSqm).toBeCloseTo(127.5);
    expect(convert(100, "AED", "AED", rates)).toBe(100);
  });

  it("adds our extra cost per container, spread over the m² in a container", () => {
    // 20 rolls of 1,120 m² = 22,400 m²; US$2,240 freight = US$0.10 a m².
    const sums = quoteSums(quote({ rolls_per_container: 20, extra_cost_per_container: 2240 }), rates, "2026-12-04");
    expect(sums.quotedPerSqm).toBeCloseTo(1.5);
    expect(sums.totalPerSqm).toBeCloseTo(1.6);
    expect(sums.perRoll).toBeCloseTo(1680);
    expect(sums.perContainer).toBeCloseTo(33600);
    expect(sums.orderValue).toBeCloseTo(179200);
  });

  it("says what is missing instead of guessing", () => {
    expect(quoteSums(quote({ price_basis: "kg" }), rates, "2026-12-04")).toMatchObject({ totalPerSqm: null, missing: ["weight in g/m²"] });
    expect(quoteSums(quote({ currency: "EUR" }), rates, "2026-12-04")).toMatchObject({ totalPerSqm: null, missing: ["USD to EUR exchange rate"] });
    expect(quoteSums(quote({ extra_cost_per_container: 2000 }), rates, "2026-12-04").missing).toEqual(["rolls per container (for the extra cost)"]);
    expect(quoteSums(quote({ valid_until: "2026-12-03" }), rates, "2026-12-04").expired).toBe(true);
    expect(quoteSums(quote({ valid_until: "2026-12-04" }), rates, "2026-12-04").expired).toBe(false);
  });

  it("ranks the cheapest first, leaves rejected and unpriced quotes at the end, and marks the fastest", () => {
    const ranked = rankQuotes(
      [
        quote({ id: "dear", unit_price: 1.8, lead_time_days: 15 }),
        quote({ id: "rejected", unit_price: 1.0, status: "rejected" }),
        quote({ id: "cheap", currency: "INR", unit_price: 127.5, lead_time_days: 25 }),
        quote({ id: "unpriced", price_basis: "kg" }),
      ],
      rates,
      "2026-12-04",
    );
    expect(ranked.map((entry) => [entry.quote.id, entry.rank])).toEqual([
      ["cheap", 1],
      ["dear", 2],
      ["rejected", null],
      ["unpriced", null],
    ]);
    expect(ranked[1].aboveBest).toBeCloseTo(20);
    expect(ranked.find((entry) => entry.fastest)?.quote.id).toBe("dear");
  });

  it("prices a purchase line, its rate and its rolls from a quote", () => {
    expect(purchaseLineFromQuote(quote({ price_basis: "kg", unit_price: 1.2, weight_gsm: 1410 }))).toEqual({ price_basis: "sqm", unit_price: 1.692, sqm_per_roll: 1120 });
    expect(purchaseLineFromQuote(quote({ price_basis: "roll", unit_price: 1680 }))).toEqual({ price_basis: "roll", unit_price: 1680, sqm_per_roll: 1120 });
    expect(purchaseLineFromQuote(quote({ roll_width_m: null }))).toBeNull();
    expect(suggestedRate("USD", "IN", rates)).toBe(85);
    expect(suggestedRate("CNY", "IN", rates)).toBeCloseTo(11.8056);
    expect(suggestedRate("INR", "IN", rates)).toBe(1);
    expect(rollsFor(112000, 1120)).toBe(100);
    expect(rollsFor(112001, 1120)).toBe(101);
    expect(rollsFor(null, 1120)).toBeNull();
    expect(rollSizeText(quote())).toBe("8 m × 140 m (1,120 m²)");
  });

  it("knows today's date in India", () => {
    expect(todayInIndia(new Date("2026-12-04T19:00:00Z"))).toBe("2026-12-05");
  });
});

describe("forms and filters", () => {
  it("reads a comparison with optional rates", () => {
    const parsed = parseForm(comparisonSchema, form({ title: " HDPE 1.5 mm ", currency: "INR", status: "open", usd_inr: "84.5", usd_cny: "", quantity_sqm: "1,12,000" }));
    expect(parsed).toMatchObject({ ok: true, data: { title: "HDPE 1.5 mm", currency: "INR", usd_inr: 84.5, usd_cny: null, quantity_sqm: 112000, product_id: null } });
    expect(parseForm(comparisonSchema, form({ title: "", currency: "GBP", status: "open" }))).toMatchObject({ ok: false });
  });

  it("needs the weight for a price per kg and the roll size for a price per roll", () => {
    const base = { comparison_id: COMPARISON_ID, supplier_id: SUPPLIER_ID, status: "received", currency: "CNY", unit_price: "9.5", meets_standard: "yes", test_report: "mill" };
    expect(parseForm(supplierQuoteSchema, form({ ...base, price_basis: "kg" }))).toEqual({ ok: false, errors: { weight_gsm: NEEDS_GSM_MESSAGE } });
    expect(parseForm(supplierQuoteSchema, form({ ...base, price_basis: "roll", roll_width_m: "8" }))).toEqual({ ok: false, errors: { roll_length_m: NEEDS_ROLL_SIZE_MESSAGE } });
    expect(parseForm(supplierQuoteSchema, form({ ...base, price_basis: "sqm", incoterm: "FOR", lead_time_days: "20", rolls_per_container: "" }))).toMatchObject({
      ok: true,
      data: { unit_price: 9.5, incoterm: "FOR", lead_time_days: 20, rolls_per_container: null, extra_cost_per_container: null },
    });
  });

  it("keeps the status filter in the address", () => {
    expect(parseComparisonFilters({ status: "decided", page: "2" })).toEqual({ status: "decided", page: 2 });
    expect(parseComparisonFilters({ status: "nope" })).toEqual({ status: null, page: 1 });
    expect(comparisonsHref({ status: "open", page: 1 })).toBe("/admin/supplier-quotes?status=open");
  });

  it("explains a supplier that still has quotes", () => {
    const error = { code: "23503", message: 'update or delete on table "suppliers" violates foreign key constraint "supplier_quotes_supplier_id_fkey" on table "supplier_quotes"' };
    expect(fromPgError(error)).toEqual({ ok: false, errors: { form: SUPPLIER_HAS_QUOTES_MESSAGE } });
  });
});

describe("actions", () => {
  it("creating a comparison opens it", async () => {
    const { queries } = fakeSupabase(() => ({ data: { id: COMPARISON_ID } }));
    await expect(saveComparison(null, form({ title: "HDPE 1.5 mm", currency: "USD", status: "open" }))).rejects.toThrow(`REDIRECT /admin/supplier-quotes/${COMPARISON_ID}`);
    expect(queries[0].table).toBe("quote_comparisons");
  });

  it("adds a quote to its comparison, and an edit never moves it to another comparison", async () => {
    const fields = { comparison_id: COMPARISON_ID, supplier_id: SUPPLIER_ID, status: "received", currency: "USD", unit_price: "1.5", price_basis: "sqm", meets_standard: "unknown", test_report: "unknown" };
    const { queries } = fakeSupabase(() => ({ data: [{ id: QUOTE_ID }] }));
    await expect(saveSupplierQuote(null, form(fields))).rejects.toThrow(`REDIRECT /admin/supplier-quotes/${COMPARISON_ID}#compare`);
    expect(queries[0].ops[0]).toMatchObject({ name: "insert", args: [{ comparison_id: COMPARISON_ID, supplier_id: SUPPLIER_ID, unit_price: 1.5 }] });

    await expect(saveSupplierQuote(null, form({ ...fields, id: QUOTE_ID }))).resolves.toEqual({ ok: true });
    const update = queries[1];
    expect(update.ops[0].name).toBe("update");
    expect(update.ops[0].args[0]).not.toHaveProperty("comparison_id");
    expect(update.ops.filter((op) => op.name === "eq").map((op) => op.args)).toEqual([
      ["id", QUOTE_ID],
      ["comparison_id", COMPARISON_ID],
    ]);
  });

  it("refuses a bad id before asking the database", async () => {
    const { queries } = fakeSupabase(() => ({ data: [] }));
    expect(await deleteSupplierQuote("nope")).toMatchObject({ ok: false });
    expect(queries).toHaveLength(0);
  });

  it("starts a purchase from a quote with one product line, and marks the quote accepted", async () => {
    const row = {
      ...quote({ id: QUOTE_ID, currency: "CNY", unit_price: 9.6, price_basis: "kg", weight_gsm: 1410 }),
      comparison_id: COMPARISON_ID,
      supplier_id: SUPPLIER_ID,
      quote_number: "Q-7",
      quote_date: "2026-12-04",
      incoterm: "FOB",
      delivery_place: "Qingdao",
      payment_terms: "30% advance",
      product_offered: "HDPE 1.5 mm GM13",
      container_type: "40ft",
      purchase_id: null,
      quote_comparisons: { title: "HDPE 1.5 mm", product_id: null },
    };
    const { queries } = fakeSupabase((query) => {
      if (query.table === "supplier_quotes" && query.ops[0].name === "select") return { data: row };
      if (query.table === "purchases") return { data: { id: PURCHASE_ID } };
      return { data: null };
    });
    await expect(startPurchaseFromQuote(null, form({ quote_id: QUOTE_ID, destination: "IN", exchange_rate: "11.8", rolls: "100" }))).rejects.toThrow(
      `REDIRECT /admin/purchases/${PURCHASE_ID}`,
    );
    const purchase = queries.find((query) => query.table === "purchases");
    expect(purchase?.ops[0].args[0]).toMatchObject({ supplier_id: SUPPLIER_ID, currency: "CNY", exchange_rate: 11.8, status: "quotation", incoterm: "FOB", quotation_number: "Q-7" });
    const item = queries.find((query) => query.table === "purchase_items");
    expect(item?.ops[0].args[0]).toMatchObject({ purchase_id: PURCHASE_ID, rolls: 100, price_basis: "sqm", unit_price: 13.536, sqm_per_roll: 1120 });
    const linked = queries.filter((query) => query.table === "supplier_quotes").at(-1);
    expect(linked?.ops[0].args[0]).toEqual({ purchase_id: PURCHASE_ID, status: "accepted" });
  });

  it("does not start a second purchase from the same quote", async () => {
    fakeSupabase(() => ({ data: { ...quote({ id: QUOTE_ID }), purchase_id: PURCHASE_ID } }));
    expect(await startPurchaseFromQuote(null, form({ quote_id: QUOTE_ID, destination: "IN", exchange_rate: "85", rolls: "10" }))).toMatchObject({ ok: false });
  });
});
