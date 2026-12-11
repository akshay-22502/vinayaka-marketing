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
  lineAmount,
  parseQuotationFilters,
  parseQuotationForm,
  containerText,
  containerTotalSqm,
  quotationFileName,
  quotationSchema,
  quotationSums,
  quotationsHref,
  taxLabel,
  termLines,
  unitPriceText,
  type QuotationItemRow,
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
const PRODUCT_2_ID = "6b1e8c7d-4d3a-4c9b-9e87-1a2f3d4c5b76";
const BUYER_ID = "1c6f3d2e-9e8b-4d4c-8f32-6b7a8e9d0c21";
const LOADING_ID = "2d7a4e3f-0f9c-4e5d-9a43-7c8b9f0e1d32";
const DISCHARGE_ID = "3e8b5f4a-1a0d-4f6e-8b54-8d9c0a1f2e43";
const PORTS = { data: [{ id: LOADING_ID, name: "Mundra", country: "India" }, { id: DISCHARGE_ID, name: "Mombasa", country: "Kenya" }] };

function form(fields: Record<string, string | string[]>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) for (const entry of Array.isArray(value) ? value : [value]) data.append(name, entry);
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
  item_product_id: PRODUCT_ID,
  item_spec_model_id: MODEL_ID,
  item_specification: "Rolls 7 m x 100 m",
  item_quantity_sqm: "25,000",
  item_price_per_sqm: "68.50",
  currency: "INR",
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
    expect(quotationSums([{ quantity_sqm: 25000, price_per_sqm: 68.5 }], 18)).toEqual({ amount: 1712500, tax: 308250, total: 2020750 });
    expect(quotationSums([{ quantity_sqm: "67200", price_per_sqm: "1.445" }], null)).toEqual({ amount: 97104, tax: null, total: 97104 });
    expect(quotationSums([{ quantity_sqm: 3, price_per_sqm: 0.335 }], "5")).toEqual({ amount: 1.01, tax: 0.05, total: 1.06 });
  });

  it("adds up several product lines, each rounded first", () => {
    const lines = [
      { quantity_sqm: 25000, price_per_sqm: 68.5 },
      { quantity_sqm: "3", price_per_sqm: "0.335" },
    ];
    expect(lines.map(lineAmount)).toEqual([1712500, 1.01]);
    expect(quotationSums(lines, 18)).toEqual({ amount: 1712501.01, tax: 308250.18, total: 2020751.19 });
    expect(quotationSums([], null)).toEqual({ amount: 0, tax: null, total: 0 });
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

describe("container text", () => {
  it("says how a line counted in containers is made up", () => {
    expect(containerText({ container_type: "40ft HC", containers: 2, sqm_per_container: "4500" }, "INR")).toBe("2 × 40 ft HC containers, 4,500 m² each");
    expect(containerText({ container_type: null, containers: 1, sqm_per_container: 12500.5 }, "USD")).toBe("1 container, 12,500.5 m² each");
    expect(containerText({ container_type: null, containers: null, sqm_per_container: null }, "INR")).toBe("");
    expect(containerTotalSqm(3, 4500.5)).toBe(13501.5);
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
  it("cleans and accepts a full quotation with its product line", () => {
    const parsed = parseQuotationForm(form(fields));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.quote).toMatchObject({ company: "Sample Infra Pvt Ltd", address: "Plot 12\nAhmedabad", tax_percent: 18, buyer_id: BUYER_ID, valid_until: "2026-12-14" });
    expect(parsed.items).toEqual([{ product_id: PRODUCT_ID, spec_model_id: MODEL_ID, specification: "Rolls 7 m x 100 m", container_type: null, containers: null, sqm_per_container: null, quantity_sqm: 25000, price_per_sqm: 68.5 }]);
  });

  it("reads several product lines in order", () => {
    const parsed = parseQuotationForm(
      form({
        ...fields,
        item_product_id: [PRODUCT_ID, PRODUCT_2_ID],
        item_spec_model_id: [MODEL_ID, ""],
        item_specification: ["", "White"],
        item_quantity_sqm: ["1000", "2,500.5"],
        item_price_per_sqm: ["10", "1.2345"],
      }),
    );
    expect(parsed.ok && parsed.items).toEqual([
      { product_id: PRODUCT_ID, spec_model_id: MODEL_ID, specification: "", container_type: null, containers: null, sqm_per_container: null, quantity_sqm: 1000, price_per_sqm: 10 },
      { product_id: PRODUCT_2_ID, spec_model_id: null, specification: "White", container_type: null, containers: null, sqm_per_container: null, quantity_sqm: 2500.5, price_per_sqm: 1.2345 },
    ]);
  });

  it("works out a line's m² from its containers", () => {
    const parsed = parseQuotationForm(
      form({
        ...fields,
        item_product_id: [PRODUCT_ID, PRODUCT_2_ID],
        item_spec_model_id: ["", ""],
        item_specification: ["", ""],
        item_container_type: ["40ft HC", ""],
        item_containers: ["3", ""],
        item_sqm_per_container: ["4,500.5", ""],
        // A posted total is ignored when the containers are filled in.
        item_quantity_sqm: ["1", "2000"],
        item_price_per_sqm: ["10", "5"],
      }),
    );
    expect(parsed.ok && parsed.items.map(({ container_type, containers, sqm_per_container, quantity_sqm }) => ({ container_type, containers, sqm_per_container, quantity_sqm }))).toEqual([
      { container_type: "40ft HC", containers: 3, sqm_per_container: 4500.5, quantity_sqm: 13501.5 },
      { container_type: null, containers: null, sqm_per_container: null, quantity_sqm: 2000 },
    ]);
  });

  it("asks for both containers and m² per container", () => {
    const parsed = parseQuotationForm(
      form({
        ...fields,
        item_product_id: [PRODUCT_ID, PRODUCT_ID, PRODUCT_ID],
        item_spec_model_id: ["", "", ""],
        item_specification: ["", "", ""],
        item_container_type: ["", "", "45ft"],
        item_containers: ["2", "", "1.5"],
        item_sqm_per_container: ["", "900", "0"],
        item_quantity_sqm: ["", "", ""],
        item_price_per_sqm: ["1", "1", "1"],
      }),
    );
    expect(!parsed.ok && parsed.errors).toEqual({
      "items.0.sqm_per_container": "Enter the m² in each container",
      "items.1.containers": "Enter how many containers",
      "items.2.container_type": "Choose the container size",
      "items.2.containers": "Enter a whole number, for example 2",
      "items.2.sqm_per_container": "Enter a number above 0",
    });
  });

  it("leaves optional parts empty as null", () => {
    const parsed = parseQuotationForm(form({ ...fields, buyer_id: "", item_spec_model_id: "", tax_percent: "", valid_until: "" }));
    expect(parsed.ok && parsed.quote).toMatchObject({ buyer_id: null, tax_percent: null, valid_until: null });
    expect(parsed.ok && parsed.items[0].spec_model_id).toBeNull();
  });

  it("says what is missing or wrong, per product line", () => {
    const parsed = parseQuotationForm(
      form({
        ...fields,
        company: " ",
        payment_terms: "",
        email: "nope",
        item_product_id: [PRODUCT_ID, ""],
        item_spec_model_id: ["", ""],
        item_specification: ["", ""],
        item_quantity_sqm: ["10", "0"],
        item_price_per_sqm: ["1", "abc"],
      }),
    );
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.errors).toEqual({
      company: "Enter the company",
      payment_terms: "Enter the payment terms",
      email: "Enter a valid email address",
      "items.1.product_id": "Choose the product",
      "items.1.quantity_sqm": "Enter a number above 0",
      "items.1.price_per_sqm": "Enter a number, for example 12.5",
    });
    // The date check needs the rest of the form to be valid first.
    const dates = parseQuotationForm(form({ ...fields, valid_until: "2026-12-01" }));
    expect(!dates.ok && dates.errors.valid_until).toBe("Valid until must be on or after the quotation date");
  });

  it("needs at least one product line, and not too many", () => {
    const none: Record<string, string> = { ...fields };
    for (const key of Object.keys(none)) if (key.startsWith("item_")) delete none[key];
    expect(parseQuotationForm(form(none))).toEqual({ ok: false, errors: { items: "Add at least one product" } });
    const many = (value: string) => Array.from({ length: 31 }, () => value);
    const tooMany = parseQuotationForm(
      form({ ...fields, item_product_id: many(PRODUCT_ID), item_spec_model_id: many(""), item_specification: many(""), item_quantity_sqm: many("1"), item_price_per_sqm: many("1") }),
    );
    expect(!tooMany.ok && tooMany.errors.items).toMatch(/at most 30/);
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
  const catalogue = (query: Query): Outcome | null => {
    if (query.table === "products") return { data: [{ id: PRODUCT_ID, name: "HDPE Geomembrane" }, { id: PRODUCT_2_ID, name: "Non-woven Geotextile" }] };
    if (query.table === "spec_models") return { data: [{ id: MODEL_ID, code: "1.5 mm", product_id: PRODUCT_ID }] };
    if (query.table === "ports") return PORTS;
    return null;
  };
  const twoLines = {
    ...fields,
    item_product_id: [PRODUCT_ID, PRODUCT_2_ID],
    item_spec_model_id: [MODEL_ID, ""],
    item_specification: ["Rolls 7 m x 100 m", ""],
    item_quantity_sqm: ["25000", "4000"],
    item_price_per_sqm: ["68.5", "22"],
  };

  it("saves a new quotation and its product lines with the names and grade codes, then opens it", async () => {
    const fake = fakeSupabase((query) => catalogue(query) ?? { data: { id: QUOTE_ID } });
    await expect(saveQuotation(null, form(twoLines))).rejects.toThrow(`REDIRECT /admin/quotations/${QUOTE_ID}?saved=1`);
    const insert = fake.queries.find((query) => query.table === "sales_quotations")?.ops.find((op) => op.name === "insert");
    expect(insert?.args[0]).toMatchObject({
      company: "Sample Infra Pvt Ltd",
      incoterm: "CIF",
      port_of_loading: "Mundra, India",
      port_of_discharge: "Mombasa, Kenya",
      production_time: "15-20 days",
      delivery_time: "18-22 days by sea",
    });
    expect(insert?.args[0]).not.toHaveProperty("product_id");
    const lines = fake.queries.find((query) => query.table === "sales_quotation_items")?.ops.find((op) => op.name === "insert");
    expect(lines?.args[0]).toEqual([
      { quotation_id: QUOTE_ID, sort_order: 0, product_id: PRODUCT_ID, product_name: "HDPE Geomembrane", spec_model_id: MODEL_ID, grade: "1.5 mm", specification: "Rolls 7 m x 100 m", container_type: null, containers: null, sqm_per_container: null, quantity_sqm: 25000, price_per_sqm: 68.5 },
      { quotation_id: QUOTE_ID, sort_order: 1, product_id: PRODUCT_2_ID, product_name: "Non-woven Geotextile", spec_model_id: null, grade: "", specification: "", container_type: null, containers: null, sqm_per_container: null, quantity_sqm: 4000, price_per_sqm: 22 },
    ]);
  });

  it("removes the new quotation again when its lines cannot be saved", async () => {
    const fake = fakeSupabase((query) => {
      if (query.table === "sales_quotation_items") return { error: { code: "XX000", message: "boom" } };
      return catalogue(query) ?? { data: { id: QUOTE_ID } };
    });
    expect(await saveQuotation(null, form(fields))).toMatchObject({ ok: false });
    const deletes = fake.queries.filter((query) => query.table === "sales_quotations" && query.ops.some((op) => op.name === "delete"));
    expect(deletes).toHaveLength(1);
  });

  it("refuses a port that is gone", async () => {
    fakeSupabase((query) => (query.table === "ports" ? { data: [PORTS.data[0]] } : (catalogue(query) ?? { data: { id: "x" } })));
    expect(await saveQuotation(null, form(fields))).toEqual({ ok: false, errors: { port_of_discharge_id: "This port no longer exists. Choose another one." } });
  });

  it("refuses a product that is gone, or a grade of another product, on the right line", async () => {
    fakeSupabase((query) => (query.table === "products" ? { data: [{ id: PRODUCT_ID, name: "P" }] } : (catalogue(query) ?? { data: { id: "x" } })));
    expect(await saveQuotation(null, form(twoLines))).toEqual({ ok: false, errors: { "items.1.product_id": "This product no longer exists. Choose another one." } });

    fakeSupabase((query) =>
      query.table === "spec_models" ? { data: [{ id: MODEL_ID, code: "1.5 mm", product_id: PRODUCT_2_ID }] } : (catalogue(query) ?? { data: { id: "x" } }),
    );
    expect(await saveQuotation(null, form(twoLines))).toMatchObject({ ok: false, errors: { "items.0.spec_model_id": expect.any(String) } });
  });

  it("updates an existing quotation in place and replaces its lines", async () => {
    const fake = fakeSupabase((query) => {
      if (query.table === "sales_quotation_items" && query.ops[0]?.name === "select") return { data: [{ id: "old-1" }, { id: "old-2" }] };
      return catalogue(query) ?? { data: [{ id: QUOTE_ID }] };
    });
    await expect(saveQuotation(null, form({ ...twoLines, id: QUOTE_ID }))).resolves.toEqual({ ok: true });
    const ops = fake.queries.find((query) => query.table === "sales_quotations")?.ops ?? [];
    expect(ops.map((op) => op.name)).toEqual(["update", "eq", "select"]);
    const itemQueries = fake.queries.filter((query) => query.table === "sales_quotation_items").map((query) => query.ops.map((op) => op.name));
    // Read the old lines, add the new ones, then remove the old ones: a failure never leaves it empty.
    expect(itemQueries).toEqual([["select", "eq"], ["insert"], ["delete", "in"]]);
    const removed = fake.queries.filter((query) => query.table === "sales_quotation_items").at(-1)?.ops.find((op) => op.name === "in");
    expect(removed?.args).toEqual(["id", ["old-1", "old-2"]]);
    expect(revalidatePath).toHaveBeenCalledWith(`/admin/quotations/${QUOTE_ID}`);
  });

  it("deletes, and copies into a new draft without the number", async () => {
    fakeSupabase(() => ({ data: [] }));
    expect(await deleteQuotation("not-an-id")).toMatchObject({ ok: false });
    expect(await deleteQuotation(QUOTE_ID)).toEqual({ ok: true });

    const fake = fakeSupabase((query) => {
      if (query.ops.some((op) => op.name === "insert")) return { data: { id: "new-id" } };
      if (query.table === "sales_quotation_items") return { data: [{ id: "line-1", quotation_id: QUOTE_ID, sort_order: 0, product_id: PRODUCT_ID, product_name: "P", quantity_sqm: "10", price_per_sqm: "2" }] };
      return { data: { id: QUOTE_ID, quote_number: "TTB-QT-261201-01", status: "sent", notes: "", created_at: "x", updated_at: "y", company: "A" } };
    });
    await expect(duplicateQuotation(QUOTE_ID)).rejects.toThrow("REDIRECT /admin/quotations/new-id");
    const insert = fake.queries.find((query) => query.table === "sales_quotations" && query.ops.some((op) => op.name === "insert"))?.ops.find((op) => op.name === "insert")?.args[0] as Record<string, unknown>;
    expect(insert).toMatchObject({ status: "draft", company: "A", notes: "Copied from TTB-QT-261201-01." });
    const lines = fake.queries.find((query) => query.table === "sales_quotation_items" && query.ops.some((op) => op.name === "insert"))?.ops[0].args[0];
    expect(lines).toEqual([{ quotation_id: "new-id", sort_order: 0, product_id: PRODUCT_ID, product_name: "P", quantity_sqm: "10", price_per_sqm: "2" }]);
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
    currency: "INR",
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
  const line = (id: string, productId: string, name: string, grade: string, modelId: string | null): QuotationItemRow => ({
    id,
    quotation_id: QUOTE_ID,
    sort_order: 0,
    product_id: productId,
    product_name: name,
    spec_model_id: modelId,
    grade,
    specification: "",
    container_type: null,
    containers: null,
    sqm_per_container: null,
    quantity_sqm: "25000",
    price_per_sqm: "68.5",
  });
  const geomembrane = {
    id: PRODUCT_ID,
    name: "HDPE Geomembrane",
    category: "Geomembrane",
    summary: "Smooth liner.",
    overview: "Extruded **HDPE**.",
    features: ["Low permeability"],
    grades: ["1.0 mm", "1.5 mm", "2.0 mm", "2.5 mm", "3.0 mm"],
    specs: [{ name: "Density", unit: "g/cm³", test_method: "ASTM D1505", values: ["≥ 0.940", "≥ 0.940", "≥ 0.940", "≥ 0.940", "≥ 0.940"] }],
    applications: [{ name: "Ponds and canals", summary: "Stops seepage." }],
  };
  const data: QuotationPdfData = {
    quote,
    items: [line("l1", PRODUCT_ID, "HDPE Geomembrane", "1.5 mm", MODEL_ID), line("l2", PRODUCT_2_ID, "Non-woven Geotextile", "", null)],
    products: [geomembrane, { ...geomembrane, id: PRODUCT_2_ID, name: "Non-woven Geotextile", grades: [], specs: [], features: [] }],
    company: { name: "TERRA TECH BHARAT INFRA PVT LTD", address: "Ahmedabad", indiaPhone: "+91 1", uaePhone: "+971 2", email: "info@example.com", website: "www.example.com" },
  };

  it("renders an A4 portrait PDF", async () => {
    const pdf = await renderToBuffer(createElement(QuotationDocument, { data }) as Parameters<typeof renderToBuffer>[0]);
    const head = pdf.subarray(0, 5).toString("latin1");
    expect(head).toBe("%PDF-");
    // A4 portrait: 595.28 x 841.89 points.
    expect(pdf.toString("latin1")).toMatch(/\/MediaBox \[0 0 595\.2\d* 841\.8\d*\]/);
  }, 30_000);

  it("renders a line counted in containers", async () => {
    const inContainers = { ...line("l1", PRODUCT_ID, "HDPE Geomembrane", "1.5 mm", MODEL_ID), container_type: "40ft HC" as const, containers: 2, sqm_per_container: "4500", quantity_sqm: "9000" };
    const pdf = await renderToBuffer(createElement(QuotationDocument, { data: { ...data, items: [inContainers, data.items[1]] } }) as Parameters<typeof renderToBuffer>[0]);
    if (process.env.QUOTE_PDF_OUT) (await import("node:fs")).writeFileSync(process.env.QUOTE_PDF_OUT, pdf);
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  }, 30_000);
});
