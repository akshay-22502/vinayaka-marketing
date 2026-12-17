import { createElement } from "react";
import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";
import { applyBuyerFilters } from "@/lib/admin/buyer-list-query";
import { parseBuyerFilters } from "@/lib/admin/buyers";
import {
  buyerExportTable,
  buyerFilterSummary,
  exportAddress,
  exportFileName,
  exportHref,
  mainContact,
  parseExportFormat,
  peopleText,
  supplierExportTable,
  tableFor,
  type BuyerExportRow,
  type ExportPerson,
  type SupplierExportRow,
} from "@/lib/admin/list-export";
import { applySupplierFilters, parseSupplierFilters } from "@/lib/admin/suppliers";
import { ListDocument } from "@/lib/list-pdf/ListDocument";
import { buildXlsx, columnLetters, crc32, sheetName, xmlText } from "@/lib/xlsx";

// The Excel and PDF downloads of Admin > Buyers and Admin > Suppliers.

const buyer: BuyerExportRow = {
  id: "b1",
  company: "Acme Roads & Bridges",
  country: "AE",
  buyer_type: "EPC contractor",
  buyer_types: { name: "Contractor" },
  interested_in: "Geogrid",
  location: "Deira",
  city: "Dubai",
  state: "",
  contact_person: "Mr. Old Text",
  phone: "+971 4 000 0000",
  mobile: "+971 50 000 0000",
  whatsapp: "",
  is_scam: false,
  scam_reason: "",
  email: "info@acme.example",
  website: "acme.example",
  priority: "high",
  status: "in_discussion",
  email_opt_out: false,
};

const supplier: SupplierExportRow = {
  id: "s1",
  name: "Taian Maker",
  country: "China",
  location: "Taian, Shandong",
  city: "Taian",
  contact_person: "",
  phone: "",
  mobile: "+86 1",
  whatsapp: "",
  is_scam: false,
  scam_reason: "",
  email: "sales@maker.example",
  website: "maker.example",
  makes: "PP biaxial geogrid",
  payment_terms: "30% advance",
  priority: "high",
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-02T00:00:00Z",
};

const naidoo: ExportPerson = { title: "Mr.", name: "Nevon Naidoo", position: "Sales Manager", phone: "", mobile: "+27 63", email: "sales@prestgelab.co.za", is_primary: true };
const other: ExportPerson = { title: "", name: "Asha", position: "", phone: "+27 11", mobile: "", email: "", is_primary: false };

/** The files in a ZIP made by zip(), read back by walking its local headers. */
function unzip(buffer: Buffer): Map<string, string> {
  const files = new Map<string, string>();
  let offset = 0;
  while (buffer.readUInt32LE(offset) === 0x04034b50) {
    const size = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const name = buffer.subarray(offset + 30, offset + 30 + nameLength).toString("utf8");
    const start = offset + 30 + nameLength;
    files.set(name, inflateRawSync(buffer.subarray(start, start + size)).toString("utf8"));
    offset = start + size;
  }
  return files;
}

describe("xlsx writer", () => {
  it("names columns like Excel", () => {
    expect([0, 25, 26, 27, 701, 702].map(columnLetters)).toEqual(["A", "Z", "AA", "AB", "ZZ", "AAA"]);
  });

  it("escapes XML and drops characters XML cannot hold", () => {
    expect(xmlText(`A & B <c> "d"\u0001`)).toBe("A &amp; B &lt;c&gt; &quot;d&quot;");
  });

  it("keeps tab names within Excel's rules", () => {
    expect(sheetName("Buyers: India/UAE [all]")).toBe("Buyers  India UAE  all");
    expect(sheetName("x".repeat(40))).toHaveLength(31);
    expect(sheetName("")).toBe("Sheet1");
  });

  it("computes the standard CRC-32", () => {
    expect(crc32(Buffer.from("123456789"))).toBe(0xcbf43926);
  });

  it("writes a workbook with a header row, text cells and a filter", () => {
    const file = buildXlsx({ name: "Buyers", columns: [{ header: "Company", width: 30 }, { header: "Phone", width: 20 }], rows: [["A & B", "+91 0123"], ["C", ""]] });
    expect(file.subarray(0, 2).toString()).toBe("PK");
    const files = unzip(file);
    expect([...files.keys()]).toEqual(["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml"]);
    const sheet = files.get("xl/worksheets/sheet1.xml") ?? "";
    expect(sheet).toContain('<c r="A1" t="inlineStr" s="1"><is><t>Company</t></is></c>');
    expect(sheet).toContain("<t>A &amp; B</t>");
    expect(sheet).toContain("<t>+91 0123</t>");
    expect(sheet).toContain('<autoFilter ref="A1:B3"/>');
    expect(sheet).toContain('state="frozen"');
  });
});

describe("export tables", () => {
  it("writes buyers with the address, main contact and every person", () => {
    const table = buyerExportTable([buyer], new Map([["b1", [other, naidoo]]]), parseBuyerFilters({}), null);
    const excel = tableFor(table, "xlsx");
    const row = Object.fromEntries(excel.columns.map((column, index) => [column.header, excel.rows[0][index]]));
    expect(row).toMatchObject({
      Company: "Acme Roads & Bridges",
      Type: "Contractor",
      Description: "EPC contractor",
      Address: "Deira, Dubai, UAE",
      Country: "UAE",
      "Contact person": "Mr. Nevon Naidoo, Sales Manager",
      Phone: "+971 4 000 0000",
      Mobile: "+971 50 000 0000",
      WhatsApp: "",
      Email: "info@acme.example",
      Website: "acme.example",
      "All people": "Mr. Nevon Naidoo, Sales Manager, +27 63, sales@prestgelab.co.za\nAsha, +27 11",
      Priority: "High",
      Status: "In discussion",
      Unsubscribed: "",
      Scam: "",
      "Why it is a scam": "",
    });
    expect(excel.columns.map((column) => column.header)).not.toContain("Phone / mobile");
  });

  it("keeps the PDF to company, type, address and contact details", () => {
    const table = tableFor(buyerExportTable([buyer], new Map(), parseBuyerFilters({}), null), "pdf");
    expect(table.columns.map((column) => column.header)).toEqual(["Company", "Type", "Address", "Contact person", "Phone / mobile", "Email", "Website"]);
    expect(table.rows[0]).toEqual(["Acme Roads & Bridges", "Contractor", "Deira, Dubai, UAE", "Mr. Old Text", "+971 4 000 0000\n+971 50 000 0000", "info@acme.example", "acme.example"]);
  });

  it("marks scam companies and adds a separate WhatsApp number", () => {
    const scam = { ...buyer, is_scam: true, scam_reason: "Lookalike email domain", whatsapp: "+971 55 111 1111" };
    const excel = tableFor(buyerExportTable([scam], new Map(), parseBuyerFilters({}), null), "xlsx");
    const row = Object.fromEntries(excel.columns.map((column, index) => [column.header, excel.rows[0][index]]));
    expect(row).toMatchObject({ Company: "[SCAM] Acme Roads & Bridges", WhatsApp: "+971 55 111 1111", Scam: "Yes", "Why it is a scam": "Lookalike email domain" });
    const pdf = tableFor(buyerExportTable([scam], new Map(), parseBuyerFilters({}), null), "pdf");
    expect(pdf.rows[0][0]).toBe("[SCAM] Acme Roads & Bridges");
    expect(pdf.rows[0][4]).toBe("+971 4 000 0000\n+971 50 000 0000\nWhatsApp +971 55 111 1111");
    // A blank WhatsApp is the mobile number, which is already in the cell.
    expect(tableFor(buyerExportTable([buyer], new Map(), parseBuyerFilters({}), null), "pdf").rows[0][4]).toBe("+971 4 000 0000\n+971 50 000 0000");
    const supplierRow = tableFor(supplierExportTable([{ ...supplier, is_scam: true, scam_reason: "Took the advance" }], new Map(), parseSupplierFilters({})), "xlsx");
    expect(supplierRow.rows[0][0]).toBe("[SCAM] Taian Maker");
    expect(supplierRow.rows[0].slice(-2)).toEqual(["Yes", "Took the advance"]);
  });

  it("writes suppliers", () => {
    const table = tableFor(supplierExportTable([supplier], new Map(), parseSupplierFilters({ country: "China" })), "xlsx");
    expect(table.filterSummary).toBe("Country: China");
    expect(table.rows[0].slice(0, 5)).toEqual(["Taian Maker", "Taian, Shandong, China", "Taian", "China", ""]);
  });

  it("writes the address once, without repeating a city already in the street address", () => {
    expect(exportAddress(["Vaishali Nagar, Jaipur 302021", "Jaipur", "Rajasthan", "India"])).toBe("Vaishali Nagar, Jaipur 302021, Rajasthan, India");
    expect(exportAddress(["", "Mumbai", "Maharashtra", "India"])).toBe("Mumbai, Maharashtra, India");
    expect(exportAddress(["Sector (67)", "Gurugram", "", "India"])).toBe("Sector (67), Gurugram, India");
    expect(exportAddress(["Thanesar", "Thane"])).toBe("Thanesar, Thane");
  });

  it("falls back to the contact person text and orders the main contact first", () => {
    expect(mainContact("Mr. X", [])).toBe("Mr. X");
    expect(peopleText([other, naidoo]).split("\n")[0]).toContain("Naidoo");
  });

  it("describes the filters in words", () => {
    const filters = parseBuyerFilters({ country: "IN", status: "contacted", has: "email", called: "no", q: "infra", email_log: "replied" });
    expect(buyerFilterSummary(filters, null)).toBe('Country: India · Company status: Contacted · Search: "infra" · Contact: Has email · Email log: Replied · Call log: Not called yet');
    expect(buyerFilterSummary(parseBuyerFilters({}), null)).toBe("");
    expect(buyerFilterSummary(parseBuyerFilters({ country: "AE,AF" }), null)).toBe("Country: UAE or All Africa");
    expect(buyerFilterSummary(parseBuyerFilters({ country: "KE,NG" }), null)).toBe("Country: Kenya or Nigeria");
    expect(buyerFilterSummary(parseBuyerFilters({ scam: "hide" }), null)).toBe("Scam: Hide scam companies");
    expect(buyerFilterSummary(parseBuyerFilters({ type: "11111111-1111-4111-8111-111111111111" }), null, "Trader")).toBe("Type: Trader");
    expect(buyerFilterSummary(parseBuyerFilters({ type: "none" }), null)).toBe("Type: No type set");
    // A buyer without a type has an empty Type cell.
    expect(tableFor(buyerExportTable([{ ...buyer, buyer_types: null }], new Map(), parseBuyerFilters({}), null), "pdf").rows[0][1]).toBe("");
  });
});

describe("export addresses", () => {
  it("keeps the list's filters, drops the page and adds the format", () => {
    expect(exportHref("/admin/buyers?country=IN&has=email&page=3", "xlsx")).toBe("/admin/buyers/export?country=IN&has=email&format=xlsx");
    expect(exportHref("/admin/suppliers", "pdf")).toBe("/admin/suppliers/export?format=pdf");
  });

  it("accepts only xlsx and pdf", () => {
    expect(parseExportFormat("xlsx")).toBe("xlsx");
    expect(parseExportFormat("csv")).toBeNull();
    expect(parseExportFormat(null)).toBeNull();
  });

  it("names the file by the day in India", () => {
    expect(exportFileName("buyers", "xlsx", new Date("2026-12-08T20:00:00Z"))).toBe("terratech-buyers-2026-12-09.xlsx");
  });
});

describe("filters as queries", () => {
  function recorder() {
    const calls: unknown[][] = [];
    const query: Record<string, (...args: unknown[]) => unknown> = {};
    for (const method of ["eq", "neq", "or", "in", "not", "ilike", "is"]) query[method] = (...args: unknown[]) => (calls.push([method, ...args]), query);
    return { query, calls };
  }

  it("applies every buyer filter the list has", () => {
    const { query, calls } = recorder();
    applyBuyerFilters(
      query,
      parseBuyerFilters({ country: "IN", city: "Pune", status: "contacted", q: "a_b", campaign: "none", called: "yes", email_log: "none", campaign_log: "opened", has: "email", scam: "hide" }),
      { emailed: ["e1"] },
    );
    expect(calls).toEqual([
      ["eq", "country", "IN"],
      ["eq", "city", "Pune"],
      ["eq", "status", "contacted"],
      ["ilike", "company", "%a\\_b%"],
      ["eq", "is_scam", false],
      ["not", "id", "in", "(e1)"],
      ["is", "email_status", null],
      ["not", "call_status", "is", "null"],
      ["eq", "campaign_status", "opened"],
      ["neq", "email", ""],
    ]);
  });

  it("narrows to buyers with, or without, a Google Maps link", () => {
    const has = recorder();
    applyBuyerFilters(has.query, parseBuyerFilters({ maps: "has" }), { emailed: [] });
    expect(has.calls).toEqual([
      ["not", "google_maps_url", "is", "null"],
      ["neq", "google_maps_url", ""],
    ]);
    const none = recorder();
    applyBuyerFilters(none.query, parseBuyerFilters({ maps: "none" }), { emailed: [] });
    expect(none.calls).toEqual([["or", 'google_maps_url.is.null,google_maps_url.eq.""']]);
    expect(buyerFilterSummary(parseBuyerFilters({ maps: "has" }), null)).toBe("Google Maps: Has a Google Maps link");
  });

  it("matches a buyer in any of several ticked countries", () => {
    const { query, calls } = recorder();
    applyBuyerFilters(query, parseBuyerFilters({ country: "IN,KE" }), { emailed: [] });
    expect(calls).toEqual([["in", "country", ["IN", "KE"]]]);
  });

  it("applies the supplier filters", () => {
    const { query, calls } = recorder();
    applySupplierFilters(query, parseSupplierFilters({ country: "China", q: "tai", has: "no-phone", scam: "only" }));
    expect(calls).toEqual([
      ["eq", "country", "China"],
      ["ilike", "name", "%tai%"],
      ["eq", "is_scam", true],
      ["eq", "phone", ""],
      ["eq", "mobile", ""],
    ]);
  });
});

describe("list PDF", () => {
  it("renders, including an empty list", async () => {
    const table = tableFor(buyerExportTable(Array.from({ length: 60 }, (_, index) => ({ ...buyer, id: `b${index}` })), new Map(), parseBuyerFilters({}), null), "pdf");
    const pdf = await renderToBuffer(createElement(ListDocument, { data: { table, madeOn: "8 December, 11:00 IST" } }) as Parameters<typeof renderToBuffer>[0]);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    const empty = await renderToBuffer(createElement(ListDocument, { data: { table: { ...table, rows: [] }, madeOn: "today" } }) as Parameters<typeof renderToBuffer>[0]);
    expect(empty.subarray(0, 5).toString()).toBe("%PDF-");
  }, 30_000);
});
