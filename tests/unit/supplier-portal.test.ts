import { describe, expect, it } from "vitest";
import { allowedPaths, type AdminAccess } from "@/lib/admin/access";
import { parseForm } from "@/lib/admin/schemas";
import {
  ageInWords,
  enteredByText,
  historyTimeline,
  priceChange,
  productItems,
  ratesByProduct,
  supplierPriceText,
  supplierProductSchema,
  supplierRateSchema,
  supplierTermsText,
  type SupplierEventRow,
  type SupplierRateRow,
} from "@/lib/supplier-portal/rates";

const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";
const G1 = "33333333-3333-4333-8333-333333333333";
const SUP = "44444444-4444-4444-8444-444444444444";

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.append(key, value);
  return data;
}

function rate(overrides: Partial<SupplierRateRow>): SupplierRateRow {
  return {
    id: "r",
    supplier_product_id: P1,
    supplier_id: SUP,
    price: 1,
    currency: "USD",
    unit: "sqm",
    incoterm: "FOB",
    place: "Qingdao",
    min_order: "",
    lead_time: "",
    notes: "",
    entered_by_kind: "supplier",
    entered_by_name: "Ms. Li",
    created_at: "2026-12-01T10:00:00Z",
    ...overrides,
  };
}

describe("supplierRateSchema", () => {
  it("reads a price with terms", () => {
    const parsed = parseForm(supplierRateSchema, form({ supplier_product_id: P1, price: "1,250.5", currency: "INR", unit: "roll", incoterm: "", place: " Mundra " }));
    expect(parsed).toEqual({
      ok: true,
      data: { supplier_product_id: P1, price: 1250.5, currency: "INR", unit: "roll", incoterm: null, place: "Mundra", min_order: "", lead_time: "", notes: "" },
    });
  });

  it("refuses a missing, zero or badly written price and unknown terms", () => {
    expect(parseForm(supplierRateSchema, form({ supplier_product_id: P1, price: "", currency: "USD", unit: "sqm" })).ok).toBe(false);
    expect(parseForm(supplierRateSchema, form({ supplier_product_id: P1, price: "0", currency: "USD", unit: "sqm" })).ok).toBe(false);
    expect(parseForm(supplierRateSchema, form({ supplier_product_id: P1, price: "1.12345", currency: "USD", unit: "sqm" })).ok).toBe(false);
    expect(parseForm(supplierRateSchema, form({ supplier_product_id: P1, price: "1", currency: "GBP", unit: "sqm" })).ok).toBe(false);
    expect(parseForm(supplierRateSchema, form({ supplier_product_id: P1, price: "1", currency: "USD", unit: "sqm", incoterm: "XYZ" })).ok).toBe(false);
    expect(parseForm(supplierRateSchema, form({ supplier_product_id: "nope", price: "1", currency: "USD", unit: "sqm" })).ok).toBe(false);
  });
});

describe("supplierProductSchema", () => {
  it("reads a product alone or a product and grade", () => {
    expect(parseForm(supplierProductSchema, form({ supplier_id: SUP, item: P1 }))).toEqual({
      ok: true,
      data: { supplier_id: SUP, item: { product_id: P1, spec_model_id: null }, notes: "" },
    });
    expect(parseForm(supplierProductSchema, form({ supplier_id: SUP, item: `${P1}:${G1}`, notes: "5.95 m rolls" }))).toEqual({
      ok: true,
      data: { supplier_id: SUP, item: { product_id: P1, spec_model_id: G1 }, notes: "5.95 m rolls" },
    });
  });

  it("refuses anything else", () => {
    for (const item of ["", "x", `${P1}:`, `${P1}:${G1}:${G1}`, `x:${G1}`]) {
      expect(parseForm(supplierProductSchema, form({ supplier_id: SUP, item })).ok).toBe(false);
    }
  });
});

describe("productItems", () => {
  it("lists each product, then its grades", () => {
    expect(
      productItems(
        [
          { id: P1, name: "PP Biaxial Geogrid" },
          { id: P2, name: "Geocell" },
        ],
        [{ id: G1, product_id: P1, code: "BX3030" }],
      ),
    ).toEqual([
      { value: P1, label: "PP Biaxial Geogrid (all grades)" },
      { value: `${P1}:${G1}`, label: "PP Biaxial Geogrid BX3030" },
      { value: P2, label: "Geocell" },
    ]);
  });
});

describe("showing prices", () => {
  it("writes the price, terms and who entered it", () => {
    expect(supplierPriceText(rate({ price: "1.15" }))).toBe("USD 1.15 / m²");
    expect(supplierTermsText(rate({ min_order: "1 x 40ft", lead_time: "15 days" }))).toBe("FOB Qingdao · Min. order 1 x 40ft · Lead time 15 days");
    expect(supplierTermsText(rate({ incoterm: null, place: "" }))).toBe("");
    expect(enteredByText(rate({}))).toBe("Ms. Li");
    expect(enteredByText(rate({ entered_by_kind: "admin", entered_by_name: "Akshay" }))).toBe("Akshay (TerraTechBharat)");
  });

  it("compares a price only with one in the same currency and unit", () => {
    expect(priceChange(rate({ price: 1.2 }), rate({ price: 1.15 }))).toBe(0.05);
    expect(priceChange(rate({ price: 1.2 }), rate({ price: 90, currency: "INR" }))).toBeNull();
    expect(priceChange(rate({ price: 1.2 }), undefined)).toBeNull();
  });

  it("says how old a price is", () => {
    const now = new Date("2026-12-10T12:00:00Z");
    expect(ageInWords("2026-12-10T08:00:00Z", now)).toBe("Today");
    expect(ageInWords("2026-12-09T08:00:00Z", now)).toBe("Yesterday");
    expect(ageInWords("2026-12-01T08:00:00Z", now)).toBe("9 days ago");
  });

  it("groups prices by product, newest first, and merges them with events", () => {
    const older = rate({ id: "a", created_at: "2026-12-01T10:00:00Z", price: 1 });
    const newer = rate({ id: "b", created_at: "2026-12-05T10:00:00Z", price: 1.1 });
    const other = rate({ id: "c", supplier_product_id: P2, created_at: "2026-12-03T10:00:00Z" });
    expect(ratesByProduct([older, other, newer]).get(P1)?.map((r) => r.id)).toEqual(["b", "a"]);

    const event: SupplierEventRow = {
      id: "e",
      supplier_id: SUP,
      action: "product_added",
      detail: "Geocell",
      member_id: null,
      supplier_product_id: P2,
      actor_kind: "admin",
      actor_name: "Akshay",
      created_at: "2026-12-02T10:00:00Z",
    };
    const timeline = historyTimeline([older, other, newer], [event]);
    expect(timeline.map((entry) => (entry.kind === "rate" ? entry.rate.id : entry.event.id))).toEqual(["b", "c", "e", "a"]);
    const first = timeline[0];
    expect(first.kind === "rate" && first.previous?.id).toBe("a");
  });
});

describe("menu", () => {
  it("shows Supplier rates to whoever may view Suppliers", () => {
    const base: AdminAccess = { userId: "u", name: "", isSuper: false, countries: null, sections: {} };
    expect(allowedPaths({ ...base, sections: { suppliers: 1 } })).toContain("/admin/supplier-rates");
    expect(allowedPaths(base)).not.toContain("/admin/supplier-rates");
  });
});
