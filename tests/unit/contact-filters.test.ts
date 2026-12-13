import { describe, expect, it } from "vitest";
import { applyContactFilters, contactFiltersParam, contactSummary, parseContactFilters, toggleContactFilter } from "@/lib/admin/contact-filters";
import { buyersHref, parseBuyerFilters } from "@/lib/admin/buyers";
import { parseSupplierFilters, suppliersHref } from "@/lib/admin/suppliers";

// The Contact filter shared by the buyers and suppliers lists.

type Call = [string, ...string[]];

function recorder() {
  const calls: Call[] = [];
  const query = {
    eq: (column: string, value: string) => (calls.push(["eq", column, value]), query),
    neq: (column: string, value: string) => (calls.push(["neq", column, value]), query),
    or: (filters: string) => (calls.push(["or", filters]), query),
  };
  return { query, calls };
}

describe("parseContactFilters", () => {
  it("keeps known values in a fixed order, once each", () => {
    expect(parseContactFilters("phone,email,EMAIL, bogus ,contact")).toEqual(["contact", "email", "phone"]);
    expect(parseContactFilters(["email", "no-phone"])).toEqual(["email", "no-phone"]);
    expect(parseContactFilters(undefined)).toEqual([]);
    expect(parseContactFilters("")).toEqual([]);
  });

  it("drops a 'no-' filter when its opposite is also asked for", () => {
    expect(parseContactFilters("email,no-email,no-phone")).toEqual(["email", "no-phone"]);
  });

  it("understands no-website and no-person from the address", () => {
    expect(parseContactFilters("no-website,no-person")).toEqual(["no-website", "no-person"]);
  });
});

describe("toggleContactFilter", () => {
  it("switches a filter on and its opposite off", () => {
    expect(toggleContactFilter(["no-email", "phone"], "email")).toEqual(["phone", "email"]);
    expect(toggleContactFilter(["email"], "no-email")).toEqual(["no-email"]);
  });

  it("switches a picked filter off", () => {
    expect(toggleContactFilter(["email", "phone"], "email")).toEqual(["phone"]);
  });
});

describe("applyContactFilters", () => {
  it("adds nothing without filters", () => {
    const { query, calls } = recorder();
    applyContactFilters(query, []);
    expect(calls).toEqual([]);
  });

  it("asks for a filled-in column for one Has filter", () => {
    const { query, calls } = recorder();
    applyContactFilters(query, ["email"]);
    expect(calls).toEqual([["neq", "email", ""]]);
  });

  it("matches any of several filters in one or=(...)", () => {
    const { query, calls } = recorder();
    applyContactFilters(query, ["email", "website", "person", "no-phone"]);
    expect(calls).toEqual([["or", 'email.neq."",website.neq."",contact_person.neq."",and(phone.eq."",mobile.eq."")']]);
  });

  it("treats the WhatsApp number, or the mobile when it is blank, as WhatsApp", () => {
    const has = recorder();
    applyContactFilters(has.query, ["whatsapp"]);
    expect(has.calls).toEqual([["or", 'whatsapp.neq."",mobile.neq.""']]);
    const missing = recorder();
    applyContactFilters(missing.query, ["no-whatsapp"]);
    expect(missing.calls).toEqual([["eq", "whatsapp", ""], ["eq", "mobile", ""]]);
    const mixed = recorder();
    applyContactFilters(mixed.query, ["email", "whatsapp"]);
    expect(mixed.calls).toEqual([["or", 'email.neq."",whatsapp.neq."",mobile.neq.""']]);
    expect(parseContactFilters("whatsapp,no-whatsapp")).toEqual(["whatsapp"]);
  });

  it("lists rows missing an email or missing a phone for No email + No phone", () => {
    const { query, calls } = recorder();
    applyContactFilters(query, ["no-email", "no-phone"]);
    expect(calls).toEqual([["or", 'email.eq."",and(phone.eq."",mobile.eq."")']]);
  });

  it("treats Phone or Mobile as a phone, and email or any phone as a way to reach them", () => {
    const { query, calls } = recorder();
    applyContactFilters(query, ["phone"]);
    applyContactFilters(query, ["contact", "phone"]);
    expect(calls).toEqual([
      ["or", 'phone.neq."",mobile.neq.""'],
      ["or", 'email.neq."",phone.neq."",mobile.neq."",phone.neq."",mobile.neq.""'],
    ]);
  });

  it("asks for every column blank for No email or phone", () => {
    const { query, calls } = recorder();
    applyContactFilters(query, ["no-contact"]);
    expect(calls).toEqual([
      ["eq", "email", ""],
      ["eq", "phone", ""],
      ["eq", "mobile", ""],
    ]);
  });
});

describe("the lists' addresses", () => {
  it("reads and writes ?has= on the buyers list", () => {
    const filters = parseBuyerFilters({ has: "phone,contact", country: "IN" });
    expect(filters.has).toEqual(["contact", "phone"]);
    expect(buyersHref(filters)).toBe("/admin/buyers?country=IN&has=contact%2Cphone");
    expect(buyersHref({ ...filters, has: [] })).toBe("/admin/buyers?country=IN");
  });

  it("reads and writes ?has= on the suppliers list", () => {
    const filters = parseSupplierFilters({ has: "email" });
    expect(filters.has).toEqual(["email"]);
    expect(suppliersHref(filters)).toBe("/admin/suppliers?has=email");
    expect(contactFiltersParam(["phone", "email"])).toBe("email,phone");
  });
});

describe("contactSummary", () => {
  it("says Any, the one filter, or the first filter and how many more", () => {
    expect(contactSummary([])).toBe("Any");
    expect(contactSummary(["email"])).toBe("Has email");
    expect(contactSummary(["email", "phone", "website"])).toBe("Has email or 2 more");
  });
});
