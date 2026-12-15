import { describe, expect, it } from "vitest";
import { callProgressGroup, calledHref, calledPercent, leftToCallHref, summarizeCallProgress, type CallProgressBuyer } from "@/lib/admin/call-progress";

// "Calls by country" on the Dashboard: called and left per country, scam companies left out.

const buyer = (country: string, call_status: string | null, extra: Partial<CallProgressBuyer> = {}): CallProgressBuyer => ({
  country,
  call_status,
  phone: "",
  mobile: "",
  whatsapp: "",
  is_scam: false,
  ...extra,
});

describe("summarizeCallProgress", () => {
  const progress = summarizeCallProgress([
    buyer("AE", "answered"),
    buyer("AE", "call_back"),
    buyer("AE", null, { phone: "+971 1" }),
    buyer("IN", null, { whatsapp: "+91 1" }),
    buyer("IN", null),
    buyer("IN", null, { mobile: "+91 2" }),
    buyer("NG", "no_answer"),
    buyer("KE", null, { phone: "+254 1" }),
    buyer("IN", null, { is_scam: true, phone: "1" }),
  ]);

  it("counts called and left for India, the UAE and All Africa, in that order", () => {
    expect(progress.countries.map((row) => [row.country, row.name, row.total, row.called, row.left, row.leftWithNumber])).toEqual([
      ["IN", "India", 3, 0, 3, 2],
      ["AE", "UAE", 3, 2, 1, 1],
      ["AF", "All Africa", 2, 1, 1, 1],
    ]);
    expect(progress.countries[2].outcomes).toEqual({ answered: 0, no_answer: 1, call_back: 0, wrong_number: 0 });
  });

  it("adds a total row and counts call outcomes", () => {
    expect(progress.total).toMatchObject({ name: "All countries", total: 8, called: 3, left: 5, leftWithNumber: 4 });
    expect(progress.total.outcomes).toEqual({ answered: 1, no_answer: 1, call_back: 1, wrong_number: 0 });
  });

  it("is empty with no buyers", () => {
    expect(summarizeCallProgress([]).countries).toEqual([]);
  });
});

describe("callProgressGroup", () => {
  it("puts every African country on the All Africa line", () => {
    expect(["IN", "AE", "KE", "ZA", "CM", null].map(callProgressGroup)).toEqual(["IN", "AE", "AF", "AF", "AF", ""]);
  });
});

describe("links and percent", () => {
  it("rounds the called share and avoids dividing by zero", () => {
    expect(calledPercent({ called: 1, total: 3 })).toBe(33);
    expect(calledPercent({ called: 0, total: 0 })).toBe(0);
  });

  it("links to the buyers list filtered by country and call log", () => {
    expect(leftToCallHref("KE")).toBe("/admin/buyers?country=KE&call_log=none&scam=hide");
    expect(leftToCallHref("KE", true)).toBe("/admin/buyers?country=KE&has=phone%2Cwhatsapp&call_log=none&scam=hide");
    expect(leftToCallHref("")).toBe("/admin/buyers?call_log=none&scam=hide");
    expect(calledHref("AE")).toBe("/admin/buyers?country=AE&call_log=any&scam=hide");
    expect(calledHref("AE", "no_answer")).toBe("/admin/buyers?country=AE&call_log=no_answer&scam=hide");
    expect(leftToCallHref("AF")).toBe("/admin/buyers?country=AF&call_log=none&scam=hide");
  });
});
