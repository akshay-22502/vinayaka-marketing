import { describe, expect, it } from "vitest";
import { allowedPaths, parseAccess } from "@/lib/admin/access";
import {
  NO_RATES_MESSAGE,
  ageText,
  changeText,
  latestRates,
  parsePriceForm,
  rateText,
  ratesMessage,
  type PriceRateRow,
} from "@/lib/admin/prices";
import { formatDate } from "@/lib/format";

const PRODUCT = "11111111-1111-4111-8111-111111111111";
const GRADE = "22222222-2222-4222-8222-222222222222";
const PORT = "33333333-3333-4333-8333-333333333333";

function form(head: Record<string, string>, rates: Record<string, string>[]): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(head)) data.append(key, value);
  for (const rate of rates) for (const [key, value] of Object.entries(rate)) data.append(`rate_${key}`, value);
  return data;
}

let created = 0;
function row(change: Partial<PriceRateRow>): PriceRateRow {
  created += 1;
  return {
    id: `id-${created}`,
    rate_date: "2026-12-21",
    product_id: PRODUCT,
    product_name: "PP Biaxial Geogrid",
    spec_model_id: GRADE,
    grade: "BX3030",
    price: 61,
    currency: "INR",
    unit: "sqm",
    incoterm: "FOB",
    port_id: PORT,
    place: "Mundra",
    notes: "",
    created_at: `2026-12-21T10:00:${String(created).padStart(2, "0")}Z`,
    ...change,
  };
}

describe("parsePriceForm", () => {
  const head = { rate_date: "2026-12-21", product_id: PRODUCT, spec_model_id: GRADE, notes: "" };

  it("reads several rates for one product and day", () => {
    const parsed = parsePriceForm(
      form(head, [
        { price: "61", currency: "INR", unit: "sqm", incoterm: "FOB", port_id: PORT, place: "" },
        { price: "1.15", currency: "USD", unit: "sqm", incoterm: "CIF", port_id: "", place: "Khor Fakkan" },
      ]),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.head).toMatchObject({ rate_date: "2026-12-21", product_id: PRODUCT, spec_model_id: GRADE });
    expect(parsed.rates).toEqual([
      { price: 61, currency: "INR", unit: "sqm", incoterm: "FOB", port_id: PORT, place: "" },
      { price: 1.15, currency: "USD", unit: "sqm", incoterm: "CIF", port_id: null, place: "Khor Fakkan" },
    ]);
  });

  it("gives each bad rate its own message and needs a product", () => {
    const parsed = parsePriceForm(
      form({ ...head, product_id: "" }, [
        { price: "61", currency: "INR", unit: "sqm", incoterm: "", port_id: "", place: "" },
        { price: "abc", currency: "GBP", unit: "sqm", incoterm: "XYZ", port_id: "", place: "" },
      ]),
    );
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.errors.product_id).toBe("Choose the product");
    expect(parsed.errors["rates.1.price"]).toMatch(/number/);
    expect(parsed.errors["rates.1.currency"]).toBeDefined();
    expect(parsed.errors["rates.1.incoterm"]).toBeDefined();
    expect(Object.keys(parsed.errors).some((key) => key.startsWith("rates.0."))).toBe(false);
  });

  it("needs a rate, a price above 0 and a real date", () => {
    const none = parsePriceForm(form(head, []));
    expect(!none.ok && none.errors.rates).toBe(NO_RATES_MESSAGE);
    const zero = parsePriceForm(form({ ...head, rate_date: "2026-02-30" }, [{ price: "0", currency: "INR", unit: "sqm", incoterm: "", port_id: "", place: "" }]));
    expect(!zero.ok && zero.errors.rate_date).toBe("Enter the date");
    expect(!zero.ok && zero.errors["rates.0.price"]).toBe("Enter a price above 0");
  });

  it("takes prices written with commas", () => {
    const parsed = parsePriceForm(form(head, [{ price: "1,250.5", currency: "INR", unit: "roll", incoterm: "", port_id: "", place: "" }]));
    expect(parsed.ok && parsed.rates[0].price).toBe(1250.5);
  });
});

describe("latest rates", () => {
  it("keeps the newest entry of each rate with its change from the one before", () => {
    const older = row({ rate_date: "2026-12-19", price: 59 });
    const today = row({ price: 61 });
    const usd = row({ currency: "USD", price: "1.1500", incoterm: "CIF", port_id: null, place: "Khor Fakkan" });
    const other = row({ product_id: "p2", product_name: "HDPE Geomembrane", grade: "1.5 mm", price: 120, rate_date: "2026-12-18" });
    const latest = latestRates([older, usd, other, today]);
    expect(latest.map((entry) => entry.rate.id)).toEqual([other.id, today.id, usd.id]);
    expect(latest[1].change).toBe(2);
    expect(latest[1].previous?.id).toBe(older.id);
    expect(latest[2].change).toBeNull();
  });

  it("reads rates as a buyer would", () => {
    expect(rateText(row({}))).toBe("INR 61 / m² FOB Mundra");
    expect(rateText(row({ currency: "USD", price: "1.1500", incoterm: "CIF", place: "Khor Fakkan" }))).toBe("USD 1.15 / m² CIF Khor Fakkan");
    expect(rateText(row({ price: 125000, unit: "ton", incoterm: null, place: "" }))).toBe("INR 1,25,000 / ton");
    expect(changeText(2, "INR")).toBe("+2");
    expect(changeText(-0.05, "USD")).toBe("−0.05");
    expect(changeText(0, "USD")).toBe("No change");
    expect(ageText("2026-12-21", "2026-12-21")).toBe("Today");
    expect(ageText("2026-12-20", "2026-12-21")).toBe("Yesterday");
    expect(ageText("2026-12-16", "2026-12-21")).toBe("5 days ago");
  });

  it("builds a message to paste into WhatsApp", () => {
    const latest = latestRates([
      row({}),
      row({ currency: "USD", price: 1.15, incoterm: "CIF", place: "Khor Fakkan" }),
      row({ product_id: "p2", product_name: "HDPE Geomembrane", grade: "1.5 mm", price: 120, rate_date: "2026-12-18" }),
    ]);
    expect(ratesMessage(latest, "2026-12-21", formatDate)).toBe(
      [
        "Rates for 21 December 2026",
        "",
        "HDPE Geomembrane 1.5 mm",
        "- INR 120 / m² FOB Mundra (rate of 18 December 2026)",
        "",
        "PP Biaxial Geogrid BX3030",
        "- INR 61 / m² FOB Mundra",
        "- USD 1.15 / m² CIF Khor Fakkan",
      ].join("\n"),
    );
  });
});

describe("Price tracker access", () => {
  it("is its own section in the menu", () => {
    expect(allowedPaths(parseAccess("u", { super: false, sections: { prices: 1 } }))).toEqual(["/admin", "/admin/prices"]);
    expect(allowedPaths(parseAccess("u", { super: true }))).toContain("/admin/prices");
  });
});
