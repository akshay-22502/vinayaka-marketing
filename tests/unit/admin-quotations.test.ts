import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";
import { parseForm } from "@/lib/admin/schemas";
import {
  DEFAULT_TERMS,
  addDays,
  amountInWords,
  incotermText,
  moneyText,
  parseQuotationFilters,
  quotationFileName,
  quotationSchema,
  quotationSums,
  quotationsHref,
  taxLabel,
  termLines,
  unitPriceText,
  type QuotationRow,
} from "@/lib/admin/quotations";
import { portLabel, portSchema, portsFor, type PortRow } from "@/lib/admin/ports";
import { QuotationDocument, type QuotationPdfData } from "@/lib/quotation-pdf/QuotationDocument";
import { pdfText } from "@/lib/quotation-pdf/text";
import { createFakeSupabase, type Outcome, type Query } from "../support/fake-supabase";

// Quote maker: sums, amount in words, the form schema, the PDF text filter, the Server Actions
// against a fake Supabase client, and a smoke test that the PDF renders.

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));
const requireAdmin = vi.fn();
vi.mock("@/lib/admin/require-admin", () => ({ requireAdmin: () => requireAdmin() }));

const { saveQuotation, deleteQuotation, duplicateQuotation } = await import("@/app/admin/(protected)/quotations/actions");

const QUOTE_ID = "4f9c6a5b-2b1e-4a7f-9c65-9e0d1b2a3f54";
const PRODUCT_ID = "5a0d7b6c-3c2f-4b8a-8d76-0f1e2c3b4a65";
const MODEL_ID = "0b5f2c1e-8d7a-4c3b-9e21-5a6f7d8c9b10";
const BUYER_ID = "1c6f3d2e-9e8b-4d4c-8f32-6b7a8e9d0c21";
const LOADING_ID = "2d7a4e3f-0f9c-4e5d-9a43-7c8b9f0e1d32";
const DISCHARGE_ID = "3e8b5f4a-1a0d-4f6e-8b54-8d9c0a1f2e43";
const PORTS = { data: [{ id: LOADING_ID, name: "Mundra", country: "India" }, { id: DISCHARGE_ID, name: "Mombasa", country: "Kenya" }] };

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

const fields = {
  quote_date: "2026-12-07",
  valid_until: "2026-12-14",
  status: "draft",
  buyer_id: BUYER_ID,
  company: "  Sample Infra Pvt Ltd ",
  contact_person: "R. Patel",
  email: "buy@example.com",
  phone: "+91 98250 00000",
  address: "Plot 12\r\nAhmedabad",
  product_id: PRODUCT_ID,
  spec_model_id: MODEL_ID,
  specification: "Rolls 7 m x 100 m",
  currency: "INR",
  quantity_sqm: "25,000",
  price_per_sqm: "68.50",
  tax_percent: "18",
  payment_terms: "30% advance, 70% before dispatch",
  incoterm: "CIF",
  port_of_loading_id: LOADING_ID,
  port_of_discharge_id: DISCHARGE_ID,
  delivery_terms: "",
  production_time: "15-20 days",
  delivery_time: "18-22 days by sea",
  terms: DEFAULT_TERMS,
  notes: "",
};

beforeEach(() => {
  revalidatePath.mockReset();
  requireAdmin.mockReset();
});

describe("quotation sums", () => {
  it("multiplies quantity by price and adds tax when a rate is given", () => {
    expect(quotationSums({ quantity_sqm: 25000, price_per_sqm: 68.5, tax_percent: 18 })).toEqual({ amount: 1712500, tax: 308250, total: 2020750 });
    expect(quotationSums({ quantity_sqm: "67200", price_per_sqm: "1.445", tax_percent: null })).toEqual({ amount: 97104, tax: null, total: 97104 });
    expect(quotationSums({ quantity_sqm: 3, price_per_sqm: 0.335, tax_percent: "5" })).toEqual({ amount: 1.01, tax: 0.05, total: 1.06 });
  });

  it("writes money and prices the local way", () => {
    expect(moneyText(2020750, "INR")).toBe("INR 20,20,750.00");
    expect(moneyText(1712500, "USD")).toBe("USD 1,712,500.00");
    expect(unitPriceText(1.445, "USD")).toBe("1.445");
    expect(unitPriceText(68.5, "INR")).toBe("68.50");
    expect(taxLabel("INR", 18)).toBe("GST 18%");
    expect(taxLabel("AED", "5.00")).toBe("VAT 5%");
  });
});

describe("amount in words", () => {
  it("uses lakh and crore for rupees", () => {
    expect(amountInWords(2020750, "INR")).toBe("Rupees Twenty Lakh Twenty Thousand Seven Hundred Fifty Only");
    expect(amountInWords(12_34_56_789.5, "INR")).toBe(
      "Rupees Twelve Crore Thirty-Four Lakh Fifty-Six Thousand Seven Hundred Eighty-Nine and Fifty Paise Only",
    );
    expect(amountInWords(0, "INR")).toBe("Rupees Zero Only");
  });

  it("uses million for dollars and dirhams", () => {
    expect(amountInWords(251932.8, "USD")).toBe("US Dollars Two Hundred Fifty-One Thousand Nine Hundred Thirty-Two and Eighty Cents Only");
    expect(amountInWords(1_000_015, "AED")).toBe("UAE Dirhams One Million Fifteen Only");
    expect(amountInWords(5, "GBP")).toBe("");
  });
});

describe("quotation form", () => {
  it("cleans and accepts a full quotation", () => {
    const parsed = parseForm(quotationSchema, form(fields));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data).toMatchObject({
      company: "Sample Infra Pvt Ltd",
      address: "Plot 12\nAhmedabad",
      quantity_sqm: 25000,
      price_per_sqm: 68.5,
      tax_percent: 18,
      buyer_id: BUYER_ID,
      spec_model_id: MODEL_ID,
      valid_until: "2026-12-14",
    });
  });

  it("leaves optional parts empty as null", () => {
    const parsed = parseForm(quotationSchema, form({ ...fields, buyer_id: "", spec_model_id: "", tax_percent: "", valid_until: "" }));
    expect(parsed.ok && parsed.data).toMatchObject({ buyer_id: null, spec_model_id: null, tax_percent: null, valid_until: null });
  });

  it("says what is missing or wrong", () => {
    const parsed = parseForm(
      quotationSchema,
      form({ ...fields, company: " ", product_id: "", quantity_sqm: "0", price_per_sqm: "abc", payment_terms: "", email: "nope", valid_until: "2026-12-01" }),
    );
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.errors).toMatchObject({
      company: "Enter the company",
      product_id: "Choose the product",
      quantity_sqm: "Enter a number above 0",
      price_per_sqm: "Enter a number, for example 12.5",
      payment_terms: "Enter the payment terms",
      email: "Enter a valid email address",
    });
    // The date check needs the rest of the form to be valid first.
    const dates = parseForm(quotationSchema, form({ ...fields, valid_until: "2026-12-01" }));
    expect(!dates.ok && dates.errors.valid_until).toBe("Valid until must be on or after the quotation date");
  });

  it("numbers the terms and names the file", () => {
    expect(termLines("1. First\n\n- Second\r\n  Third  ")).toEqual(["First", "Second", "Third"]);
    expect(quotationFileName({ quote_number: "TTB-QT-261207-01", company: "Sample / Infra: Pvt Ltd" })).toBe("TTB-QT-261207-01 Sample Infra Pvt Ltd.pdf");
    expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
  });

  it("names the Incoterm's place: where goods leave for FOB and EXW, where they arrive otherwise", () => {
    const ports = { port_of_loading: "Mundra, India", port_of_discharge: "Mombasa, Kenya" };
    expect(incotermText({ ...ports, incoterm: "CIF" })).toBe("CIF Mombasa, Kenya");
    expect(incotermText({ ...ports, incoterm: "FOB" })).toBe("FOB Mundra, India");
    expect(incotermText({ ...ports, incoterm: "FOR" })).toBe("FOR");
    expect(incotermText({ port_of_loading: "", port_of_discharge: "", incoterm: "CFR" })).toBe("CFR");
    expect(incotermText({ ...ports, incoterm: null })).toBe("");
    expect(parseForm(quotationSchema, form({ ...fields, incoterm: "XYZ" }))).toMatchObject({ ok: false, errors: { incoterm: "Choose the Incoterm" } });
  });

  it("checks a port", () => {
    expect(parseForm(portSchema, form({ name: " Mombasa ", country: "Kenya", code: "ke mba", role: "discharge", notes: "", sort_order: "" }))).toEqual({
      ok: true,
      data: { name: "Mombasa", country: "Kenya", code: "KEMBA", role: "discharge", notes: "", sort_order: 0 },
    });
    expect(parseForm(portSchema, form({ name: "", country: "", code: "MOMBASA", role: "sea", sort_order: "x" }))).toMatchObject({
      ok: false,
      errors: { name: "Enter the port's name", country: "Enter the country", code: "A port code is 5 letters, for example INMUN", role: "Choose how the port is used", sort_order: "Enter a whole number" },
    });
    const ports = [
      { id: "a", name: "Mundra", country: "India", code: "", role: "both", notes: "", sort_order: 0 },
      { id: "b", name: "Shanghai", country: "China", code: "", role: "loading", notes: "", sort_order: 0 },
      { id: "c", name: "Tema", country: "Ghana", code: "", role: "discharge", notes: "", sort_order: 0 },
    ] as PortRow[];
    expect(portsFor(ports, "loading").map((port) => port.id)).toEqual(["a", "b"]);
    expect(portsFor(ports, "discharge").map((port) => port.id)).toEqual(["a", "c"]);
    expect(portLabel(ports[2])).toBe("Tema, Ghana");
  });

  it("reads the list filters", () => {
    expect(parseQuotationFilters({ status: "sent", page: "2" })).toEqual({ status: "sent", page: 2 });
    expect(parseQuotationFilters({ status: "bogus", page: "x" })).toEqual({ status: null, page: 1 });
    expect(quotationsHref({ status: "lost", page: 3 })).toBe("/admin/quotations?status=lost&page=3");
  });
});

describe("PDF text", () => {
  it("keeps what Helvetica can print and spells out the rest", () => {
    expect(pdfText("1.5 mm × 7 m, 2.0–3.0 %, g/cm³, 25 m²")).toBe("1.5 mm × 7 m, 2.0–3.0 %, g/cm³, 25 m²");
    expect(pdfText("≥ 22 kN/m, ₹ 68")).toBe(">= 22 kN/m, Rs. 68");
    expect(pdfText("Łódź 中")).toBe("?ódz ?");
    expect(pdfText(null)).toBe("");
  });
});

describe("quotation actions", () => {
  it("saves a new quotation with the product's name and the grade's code, then opens it", async () => {
    const fake = fakeSupabase((query) => {
      if (query.table === "products") return { data: { id: PRODUCT_ID, name: "HDPE Geomembrane" } };
      if (query.table === "spec_models") return { data: { code: "1.5 mm" } };
      if (query.table === "ports") return PORTS;
      return { data: { id: QUOTE_ID } };
    });
    await expect(saveQuotation(null, form(fields))).rejects.toThrow(`REDIRECT /admin/quotations/${QUOTE_ID}?saved=1`);
    const insert = fake.queries.find((query) => query.table === "sales_quotations")?.ops.find((op) => op.name === "insert");
    expect(insert?.args[0]).toMatchObject({
      product_name: "HDPE Geomembrane",
      grade: "1.5 mm",
      company: "Sample Infra Pvt Ltd",
      quantity_sqm: 25000,
      incoterm: "CIF",
      port_of_loading: "Mundra, India",
      port_of_discharge: "Mombasa, Kenya",
      production_time: "15-20 days",
      delivery_time: "18-22 days by sea",
    });
    // The grade must belong to the product.
    const gradeQuery = fake.queries.find((query) => query.table === "spec_models");
    expect(gradeQuery?.ops).toContainEqual({ name: "eq", args: ["product_id", PRODUCT_ID] });
  });

  it("refuses a port that is gone", async () => {
    fakeSupabase((query) => {
      if (query.table === "products") return { data: { id: PRODUCT_ID, name: "P" } };
      if (query.table === "spec_models") return { data: { code: "1.5 mm" } };
      if (query.table === "ports") return { data: [PORTS.data[0]] };
      return { data: { id: "x" } };
    });
    expect(await saveQuotation(null, form(fields))).toEqual({ ok: false, errors: { port_of_discharge_id: "This port no longer exists. Choose another one." } });
  });

  it("refuses a product or grade that is gone", async () => {
    fakeSupabase((query) => (query.table === "products" ? { data: null } : { data: { id: "x" } }));
    expect(await saveQuotation(null, form(fields))).toEqual({ ok: false, errors: { product_id: "This product no longer exists. Choose another one." } });

    fakeSupabase((query) => (query.table === "products" ? { data: { id: PRODUCT_ID, name: "P" } } : query.table === "spec_models" ? { data: null } : { data: { id: "x" } }));
    expect(await saveQuotation(null, form(fields))).toMatchObject({ ok: false, errors: { spec_model_id: expect.any(String) } });
  });

  it("updates an existing quotation in place", async () => {
    const fake = fakeSupabase((query) => {
      if (query.table === "products") return { data: { id: PRODUCT_ID, name: "HDPE Geomembrane" } };
      if (query.table === "spec_models") return { data: { code: "1.5 mm" } };
      if (query.table === "ports") return PORTS;
      return { data: [{ id: QUOTE_ID }] };
    });
    await expect(saveQuotation(null, form({ ...fields, id: QUOTE_ID }))).resolves.toEqual({ ok: true });
    const ops = fake.queries.find((query) => query.table === "sales_quotations")?.ops ?? [];
    expect(ops.map((op) => op.name)).toEqual(["update", "eq", "select"]);
    expect(revalidatePath).toHaveBeenCalledWith(`/admin/quotations/${QUOTE_ID}`);
  });

  it("deletes, and copies into a new draft without the number", async () => {
    fakeSupabase(() => ({ data: [] }));
    expect(await deleteQuotation("not-an-id")).toMatchObject({ ok: false });
    expect(await deleteQuotation(QUOTE_ID)).toEqual({ ok: true });

    const fake = fakeSupabase((query) =>
      query.ops.some((op) => op.name === "insert")
        ? { data: { id: "new-id" } }
        : { data: { id: QUOTE_ID, quote_number: "TTB-QT-261201-01", status: "sent", notes: "", created_at: "x", updated_at: "y", company: "A" } },
    );
    await expect(duplicateQuotation(QUOTE_ID)).rejects.toThrow("REDIRECT /admin/quotations/new-id");
    const insert = fake.queries.at(-1)?.ops.find((op) => op.name === "insert")?.args[0] as Record<string, unknown>;
    expect(insert).toMatchObject({ status: "draft", company: "A", notes: "Copied from TTB-QT-261201-01." });
    expect(insert).not.toHaveProperty("quote_number");
    expect(insert).not.toHaveProperty("id");
  });
});

describe("quotation PDF", () => {
  const quote: QuotationRow = {
    id: QUOTE_ID,
    quote_number: "TTB-QT-261207-01",
    quote_date: "2026-12-07",
    valid_until: "2026-12-14",
    status: "draft",
    buyer_id: null,
    company: "Sample Infra Pvt Ltd",
    contact_person: "R. Patel",
    email: "",
    phone: "",
    address: "Ahmedabad",
    product_id: PRODUCT_ID,
    product_name: "HDPE Geomembrane",
    spec_model_id: MODEL_ID,
    grade: "1.5 mm",
    specification: "",
    currency: "INR",
    quantity_sqm: "25000",
    price_per_sqm: "68.5",
    tax_percent: "18",
    payment_terms: "100% advance before dispatch",
    incoterm: "CIF",
    port_of_loading_id: LOADING_ID,
    port_of_loading: "Mundra, India",
    port_of_discharge_id: DISCHARGE_ID,
    port_of_discharge: "Mombasa, Kenya",
    delivery_terms: "",
    production_time: "15-20 days",
    delivery_time: "18-22 days",
    terms: DEFAULT_TERMS,
    notes: "private",
    created_at: "",
    updated_at: "",
  };
  const data: QuotationPdfData = {
    quote,
    product: { name: "HDPE Geomembrane", category: "Geomembrane", summary: "Smooth liner.", overview: "Extruded **HDPE**.", features: ["Low permeability"] },
    specs: [{ name: "Density", unit: "g/cm³", test_method: "ASTM D1505", value: "≥ 0.940" }],
    applications: [{ name: "Ponds and canals", summary: "Stops seepage." }],
    company: { name: "TerraTechBharat", address: "Ahmedabad", indiaPhone: "+91 1", uaePhone: "+971 2", email: "info@example.com", website: "www.example.com" },
  };

  it("renders an A4 portrait PDF", async () => {
    const pdf = await renderToBuffer(createElement(QuotationDocument, { data }) as Parameters<typeof renderToBuffer>[0]);
    const head = pdf.subarray(0, 5).toString("latin1");
    expect(head).toBe("%PDF-");
    // A4 portrait: 595.28 x 841.89 points.
    expect(pdf.toString("latin1")).toMatch(/\/MediaBox \[0 0 595\.2\d* 841\.8\d*\]/);
  }, 30_000);
});
