import { describe, expect, it } from "vitest";
import {
  companyValue,
  linkedinHref,
  newPersonHref,
  orFilterText,
  parseCompanyValue,
  parsePeopleFilters,
  peopleHref,
  personName,
  personSchema,
  personWhatsapp,
} from "@/lib/admin/people";
import { parseInput } from "@/lib/admin/schemas";

const BUYER = "ce89175e-f2b4-42d3-8f80-4b9b5080ab30";

describe("company values", () => {
  it("round-trips buyer and supplier refs", () => {
    expect(parseCompanyValue(companyValue({ kind: "buyer", id: BUYER }))).toEqual({ kind: "buyer", id: BUYER });
    expect(parseCompanyValue(`supplier:${BUYER.toUpperCase()}`)).toEqual({ kind: "supplier", id: BUYER });
  });

  it("rejects anything else", () => {
    for (const value of ["", "buyer:", "buyer:abc", "customer:" + BUYER, BUYER, null, 3]) {
      expect(parseCompanyValue(value)).toBeNull();
    }
  });

  it("links to the add page for a company", () => {
    expect(newPersonHref({ kind: "buyer", id: BUYER })).toBe(`/admin/people/new?company=buyer%3A${BUYER}`);
  });
});

describe("person helpers", () => {
  it("joins title and name", () => {
    expect(personName({ title: "Mr.", name: "Nevon Naidoo" })).toBe("Mr. Nevon Naidoo");
    expect(personName({ title: "", name: "Vikas" })).toBe("Vikas");
  });

  it("uses the mobile for WhatsApp when WhatsApp is blank", () => {
    expect(personWhatsapp({ whatsapp: "", mobile: "+27 63 029 0809" })).toBe("+27 63 029 0809");
    expect(personWhatsapp({ whatsapp: "+27 11", mobile: "+27 63" })).toBe("+27 11");
  });

  it("only links LinkedIn addresses", () => {
    expect(linkedinHref("linkedin.com/in/nevon")).toBe("https://linkedin.com/in/nevon");
    expect(linkedinHref("http://za.linkedin.com/in/nevon")).toBe("https://za.linkedin.com/in/nevon");
    expect(linkedinHref("https://evil.com/linkedin.com")).toBeNull();
    expect(linkedinHref("javascript:alert(1)")).toBeNull();
    expect(linkedinHref("")).toBeNull();
  });
});

describe("personSchema", () => {
  const base = { company: `buyer:${BUYER}`, name: " Nevon Naidoo ", title: "Mr.", position: "Sales Manager" };

  it("turns the company into buyer_id / supplier_id", () => {
    const parsed = parseInput(personSchema, { ...base, is_primary: "on", email: "sales@prestigelab.co.za" });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data).toMatchObject({
      buyer_id: BUYER,
      supplier_id: null,
      name: "Nevon Naidoo",
      title: "Mr.",
      position: "Sales Manager",
      is_primary: true,
      phone: "",
    });
    expect(parsed.data).not.toHaveProperty("company");
  });

  it("needs a company and a name", () => {
    const parsed = parseInput(personSchema, { company: "", name: "" });
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.errors.company).toBe("Choose the company");
    expect(parsed.errors.name).toBe("Enter the name");
  });

  it("checks the title, email and LinkedIn", () => {
    const parsed = parseInput(personSchema, { ...base, title: "Sir", email: "not an email", linkedin: "facebook.com/x" });
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(Object.keys(parsed.errors).sort()).toEqual(["email", "linkedin", "title"]);
  });

  it("is not the main contact when the box is unticked", () => {
    const parsed = parseInput(personSchema, base);
    expect(parsed.ok && parsed.data.is_primary).toBe(false);
  });
});

describe("people list filters", () => {
  it("reads and writes the address", () => {
    const filters = parsePeopleFilters({ q: " naidoo ", kind: "buyer", page: "2" });
    expect(filters).toEqual({ q: "naidoo", kind: "buyer", page: 2 });
    expect(peopleHref(filters)).toBe("/admin/people?kind=buyer&q=naidoo&page=2");
    expect(parsePeopleFilters({ kind: "other", page: "x" })).toEqual({ q: "", kind: "", page: 1 });
    expect(peopleHref({})).toBe("/admin/people");
  });

  it("strips characters that would change a PostgREST or filter", () => {
    expect(orFilterText('a,b),name.eq.(x) "%_*\\')).toBe("a b name.eq. x");
    expect(orFilterText("sales@prestgelab.co.za")).toBe("sales@prestgelab.co.za");
    expect(orFilterText("+27 63")).toBe("+27 63");
  });
});
