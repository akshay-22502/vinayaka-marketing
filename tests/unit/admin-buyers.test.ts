import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AFRICA_COUNTRIES,
  buyerCountriesParam,
  buyerCountryLabel,
  buyerCountryNames,
  hasAllAfrica,
  parseBuyerCountries,
  toggleAllAfrica,
  toggleBuyerCountry,
  NOTE_EMPTY_MESSAGE,
  buyerNoteEditSchema,
  buyerNoteSchema,
  buyerPlace,
  buyerSchema,
  buyerTypeSchema,
  companyWhatsapp,
  buyersHref,
  containsPattern,
  distinctCities,
  newBuyerSchema,
  openingBuyerFilters,
  parseBuyerFilters,
  sentCampaignsByBuyer,
  googleMapsHref,
  samePhone,
  websiteHref,
} from "@/lib/admin/buyers";
import { parseForm, parseInput } from "@/lib/admin/schemas";
import { createFakeSupabase, type Outcome, type Query } from "../support/fake-supabase";

// The wholesale buyers list: its filters, form schemas and Server Actions against a fake Supabase
// client. RLS, the trigger that applies a note's status and the screens run in tests/db and tests/e2e.

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));

const requireAdmin = vi.fn();
vi.mock("@/lib/admin/require-admin", () => ({ requireAdmin: () => requireAdmin() }));

const { addBuyerLog, addBuyerNote, deleteBuyer, deleteBuyerLog, deleteBuyerNote, saveBuyer, setCampaignReplied, updateBuyerLog, updateBuyerNote } = await import("@/app/admin/(protected)/buyers/actions");

const BUYER_ID = "0b5f2c1e-8d7a-4c3b-9e21-5a6f7d8c9b10";
const NOTE_ID = "1c6f3d2e-9e8b-4d4c-8f32-6b7a8e9d0c21";

function fakeSupabase(answer?: (query: Query) => Outcome) {
  const fake = createFakeSupabase({ answer: answer ?? (() => ({ data: [{ id: BUYER_ID, buyer_id: BUYER_ID }] })) });
  requireAdmin.mockResolvedValue({ userId: "admin-1", supabase: fake.supabase });
  return fake;
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
}

const opNames = (query: Query) => query.ops.map((op) => op.name);

beforeEach(() => {
  requireAdmin.mockReset();
  revalidatePath.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("sentCampaignsByBuyer", () => {
  it("groups sent campaigns per buyer, newest first, once each", () => {
    const names = new Map([["c1", "1. Intro"], ["c2", "2. Grade guide"]]);
    const result = sentCampaignsByBuyer(
      [
        { buyer_id: "b1", campaign_id: "c1", sent_at: "2026-11-29T10:00:00Z" },
        { buyer_id: "b1", campaign_id: "c2", sent_at: "2026-12-02T10:00:00Z" },
        { buyer_id: "b1", campaign_id: "c1", sent_at: "2026-11-29T10:00:00Z" },
        { buyer_id: "b2", campaign_id: "gone", sent_at: null },
        { buyer_id: null, campaign_id: "c1", sent_at: null },
      ],
      names,
    );
    expect(result.get("b1")?.map((s) => s.name)).toEqual(["2. Grade guide", "1. Intro"]);
    expect(result.get("b2")?.[0].name).toBe("Deleted campaign");
    expect(result.size).toBe(2);
  });
});

describe("the Country filter (several countries, All Africa)", () => {
  const name = (code: string) => ({ IN: "India", AE: "UAE", KE: "Kenya", NG: "Nigeria", GH: "Ghana" })[code] ?? code;

  it("reads several countries, AF for all of Africa, and drops unknown ones", () => {
    expect(parseBuyerCountries("NG,ke,US")).toEqual(["KE", "NG"]);
    expect(parseBuyerCountries(["IN", "AE"])).toEqual(["IN", "AE"]);
    expect(parseBuyerCountries("AF")).toEqual([...AFRICA_COUNTRIES]);
    expect(parseBuyerCountries("IN,AF")).toEqual(["IN", ...AFRICA_COUNTRIES]);
    expect(parseBuyerCountries(undefined)).toEqual([]);
    expect(parseBuyerFilters({ country: "AE,KE" }).country).toEqual(["AE", "KE"]);
  });

  it("writes AF in the address when every African country is ticked", () => {
    expect(buyersHref({ country: [...AFRICA_COUNTRIES] })).toBe("/admin/buyers?country=AF");
    expect(buyersHref({ country: ["IN", ...AFRICA_COUNTRIES] })).toBe("/admin/buyers?country=IN%2CAF");
    expect(buyersHref({ country: ["NG", "KE"] })).toBe("/admin/buyers?country=KE%2CNG");
    expect(parseBuyerFilters({ country: buyerCountriesParam(["IN", ...AFRICA_COUNTRIES]) }).country).toEqual(["IN", ...AFRICA_COUNTRIES]);
  });

  it("ticks and unticks one country, or all of Africa at once", () => {
    expect(toggleBuyerCountry(["NG"], "KE")).toEqual(["KE", "NG"]);
    expect(toggleBuyerCountry(["KE", "NG"], "KE")).toEqual(["NG"]);
    expect(toggleAllAfrica(["IN", "KE"])).toEqual(["IN", ...AFRICA_COUNTRIES]);
    expect(toggleAllAfrica(["IN", ...AFRICA_COUNTRIES])).toEqual(["IN"]);
    expect(hasAllAfrica([...AFRICA_COUNTRIES])).toBe(true);
    expect(hasAllAfrica(toggleBuyerCountry([...AFRICA_COUNTRIES], "KE"))).toBe(false);
    expect(AFRICA_COUNTRIES).toContain("CM");
  });

  it("says which countries are ticked", () => {
    expect(buyerCountryLabel([], name)).toBe("All");
    expect(buyerCountryLabel(["KE"], name)).toBe("Kenya");
    expect(buyerCountryLabel(["IN", ...AFRICA_COUNTRIES], name)).toBe("India, All Africa");
    expect(buyerCountryLabel(["KE", "NG", "GH"], name)).toBe("Kenya, Nigeria +1");
    expect(buyerCountryNames(["AE", ...AFRICA_COUNTRIES], name)).toEqual(["UAE", "All Africa"]);
  });
});

describe("parseBuyerFilters and buyersHref", () => {
  it("reads known values and ignores the rest", () => {
    expect(parseBuyerFilters({ country: "AE", city: " Dubai ", status: "in_discussion", q: "  dutco ", page: "2" })).toEqual({
      country: ["AE"],
      city: "Dubai",
      status: "in_discussion",
      q: "dutco",
      campaign: "",
      has: [],
      emailLog: "",
      callLog: "",
      campaignLog: "",
      maps: "",
      scam: "",
      type: "",
      priority: "",
      sort: "company",
      dir: "asc",
      page: 2,
    });
    expect(parseBuyerFilters({ country: "US", status: "__proto__", page: "-1" })).toEqual({
      country: [],
      city: "",
      status: null,
      q: "",
      campaign: "",
      has: [],
      emailLog: "",
      callLog: "",
      campaignLog: "",
      maps: "",
      scam: "",
      type: "",
      priority: "",
      sort: "company",
      dir: "asc",
      page: 1,
    });
    expect(parseBuyerFilters({ q: "x".repeat(300) }).q).toHaveLength(100);
    expect(parseBuyerFilters({ scam: "hide" }).scam).toBe("hide");
    expect(parseBuyerFilters({ scam: "only" }).scam).toBe("only");
    expect(parseBuyerFilters({ scam: "yes" }).scam).toBe("");
    expect(buyersHref({ scam: "only", page: 1 })).toBe("/admin/buyers?scam=only");
    expect(parseBuyerFilters({ maps: "has" }).maps).toBe("has");
    expect(parseBuyerFilters({ maps: "none" }).maps).toBe("none");
    expect(parseBuyerFilters({ maps: "yes" }).maps).toBe("");
    expect(buyersHref({ maps: "has", page: 1 })).toBe("/admin/buyers?maps=has");
    expect(parseBuyerFilters({ type: "none" }).type).toBe("none");
    expect(parseBuyerFilters({ type: "11111111-1111-4111-8111-11111111111A" }).type).toBe("11111111-1111-4111-8111-11111111111a");
    expect(parseBuyerFilters({ type: "trader" }).type).toBe("");
    expect(buyersHref({ type: "none", page: 1 })).toBe("/admin/buyers?type=none");
    expect(parseBuyerFilters({ campaign: "none" }).campaign).toBe("none");
    expect(parseBuyerFilters({ campaign: "any" }).campaign).toBe("any");
    expect(parseBuyerFilters({ campaign: "11111111-1111-4111-8111-11111111111A" }).campaign).toBe("11111111-1111-4111-8111-11111111111a");
    expect(parseBuyerFilters({ campaign: "x'); drop" }).campaign).toBe("");
    // The old Calls filter still works, as the Call log's "any" and "none".
    expect(parseBuyerFilters({ called: "yes" }).callLog).toBe("any");
    expect(parseBuyerFilters({ called: "no" }).callLog).toBe("none");
    expect(parseBuyerFilters({ called: "maybe" }).callLog).toBe("");
    expect(parseBuyerFilters({ call_log: "call_back" }).callLog).toBe("call_back");
    expect(parseBuyerFilters({ call_log: "replied" }).callLog).toBe("");
    expect(parseBuyerFilters({ email_log: "replied" }).emailLog).toBe("replied");
    expect(parseBuyerFilters({ email_log: "opened" }).emailLog).toBe("");
    expect(parseBuyerFilters({ campaign_log: "opened" }).campaignLog).toBe("opened");
    expect(parseBuyerFilters({ campaign_log: "none" }).campaignLog).toBe("none");
    expect(buyersHref({ country: ["IN"], callLog: "none" })).toBe("/admin/buyers?country=IN&call_log=none");
    expect(buyersHref({ emailLog: "replied", campaignLog: "any" })).toBe("/admin/buyers?email_log=replied&campaign_log=any");
  });

  it("reads and writes the Priority filter and the sort", () => {
    expect(parseBuyerFilters({ priority: "high" }).priority).toBe("high");
    expect(parseBuyerFilters({ priority: "none" }).priority).toBe("none");
    expect(parseBuyerFilters({ priority: "urgent" }).priority).toBe("");
    expect(parseBuyerFilters({ sort: "priority", dir: "desc" })).toMatchObject({ sort: "priority", dir: "desc" });
    expect(parseBuyerFilters({ sort: "email", dir: "sideways" })).toMatchObject({ sort: "company", dir: "asc" });
    expect(buyersHref({ priority: "high", sort: "priority", dir: "asc" })).toBe("/admin/buyers?priority=high&sort=priority");
    expect(buyersHref({ sort: "company", dir: "desc", page: 2 })).toBe("/admin/buyers?dir=desc&page=2");
    expect(buyersHref({ sort: "company", dir: "asc" })).toBe("/admin/buyers?country=all");
  });

  it("opens on the UAE when the address is empty, unless the admin may not see it", () => {
    expect(openingBuyerFilters({}, null).country).toEqual(["AE"]);
    expect(openingBuyerFilters({ country: undefined }, ["AE", "IN"]).country).toEqual(["AE"]);
    expect(openingBuyerFilters({}, ["IN"]).country).toEqual([]);
    // Anything chosen is left alone: all countries, another country, or a link from the dashboard.
    expect(openingBuyerFilters({ country: "all" }, null).country).toEqual([]);
    expect(openingBuyerFilters({ country: "IN" }, null).country).toEqual(["IN"]);
    expect(openingBuyerFilters({ call_log: "call_back" }, null).country).toEqual([]);
  });

  it("writes only the filters that are set", () => {
    expect(buyersHref({})).toBe("/admin/buyers?country=all");
    expect(buyersHref({ country: ["IN"], status: "onboarded", q: "L&T", page: 3 })).toBe(
      "/admin/buyers?country=IN&status=onboarded&q=L%26T&page=3",
    );
    expect(buyersHref({ country: [], page: 1 })).toBe("/admin/buyers?country=all");
    expect(buyersHref({ country: ["IN"], city: "Jaipur", q: "infra" })).toBe("/admin/buyers?country=IN&city=Jaipur&q=infra");
    expect(buyersHref({ city: "" })).toBe("/admin/buyers?country=all");
    expect(buyersHref({ campaign: "none", country: ["NG"] })).toBe("/admin/buyers?country=NG&campaign=none");
  });

  it("lists each city once, A to Z, without blanks", () => {
    expect(distinctCities([{ city: "Jaipur" }, { city: "" }, { city: "ahmedabad" }, { city: " Jaipur " }, { city: null }, { city: "Udaipur" }])).toEqual([
      "ahmedabad",
      "Jaipur",
      "Udaipur",
    ]);
  });

  it("writes a buyer's place without repeating a part", () => {
    expect(buyerPlace({ location: "Deira", city: "Dubai", state: "Dubai" }, "United Arab Emirates (UAE)")).toBe(
      "Deira, Dubai, United Arab Emirates (UAE)",
    );
    expect(buyerPlace({ location: "", city: "Jaipur", state: "Rajasthan" }, "India")).toBe("Jaipur, Rajasthan, India");
    expect(buyerPlace({ location: "", city: "", state: "" }, "India")).toBe("India");
  });

  it("makes a search match only what was typed", () => {
    expect(containsPattern("dutco")).toBe("%dutco%");
    expect(containsPattern("50%_a\\b")).toBe("%50\\%\\_a\\\\b%");
  });
});

describe("websiteHref", () => {
  it("links http(s) sites and adds https:// to a bare domain", () => {
    expect(websiteHref("https://www.dutcotennant.com")).toBe("https://www.dutcotennant.com/");
    expect(websiteHref("bmc-gulf.com")).toBe("https://bmc-gulf.com/");
  });

  it("does not link anything else", () => {
    expect(websiteHref("")).toBeNull();
    expect(websiteHref("javascript:alert(1)")).toBeNull();
    expect(websiteHref("not a site")).toBeNull();
    expect(websiteHref("localhost")).toBeNull();
  });
});

describe("googleMapsHref", () => {
  it("links a Google Maps listing", () => {
    const listing = "https://www.google.com/maps/search/?api=1&query=GR%20Infraprojects&query_place_id=ChIJsZGeF3geDTkR7nOdYLRF0SI";
    expect(googleMapsHref(listing)).toBe(listing);
    expect(googleMapsHref(" https://maps.app.goo.gl/abc123 ")).toBe("https://maps.app.goo.gl/abc123");
    expect(googleMapsHref("https://maps.google.com/?cid=123")).toBe("https://maps.google.com/?cid=123");
  });

  it("does not link anything else or an empty field", () => {
    expect(googleMapsHref(null)).toBeNull();
    expect(googleMapsHref(undefined)).toBeNull();
    expect(googleMapsHref("  ")).toBeNull();
    expect(googleMapsHref("javascript:alert(1)")).toBeNull();
    expect(googleMapsHref("http://www.google.com/maps/place/x")).toBeNull();
    expect(googleMapsHref("https://www.google.com/search?q=x")).toBeNull();
    expect(googleMapsHref("https://google.com.evil.example/maps")).toBeNull();
    expect(googleMapsHref("not a link")).toBeNull();
  });
});

describe("samePhone", () => {
  it("matches the same number written differently, with or without the country code", () => {
    expect(samePhone("+91 124 643 5000", "+91 124 643 5000")).toBe(true);
    expect(samePhone("079-26309789", "+91 79 2630 9789")).toBe(true);
    expect(samePhone("06 530 0252", "+971 6 530 0252")).toBe(true);
  });

  it("tells different or missing numbers apart", () => {
    expect(samePhone("+91 22 6640 4200", "+91 22 6733 6400")).toBe(false);
    expect(samePhone("", "+971 6 530 0252")).toBe(false);
    expect(samePhone(null, "+971 6 530 0252")).toBe(false);
    expect(samePhone("123", "+971 4 123")).toBe(false);
  });
});

describe("buyer schemas", () => {
  it("a new buyer needs a company and a country, and starts at the chosen status", () => {
    expect(parseForm(newBuyerSchema, form({ company: " ", country: "", status: "not_contacted" }))).toEqual({
      ok: false,
      errors: { company: "Enter the company name", country: "Choose a country" },
    });
    const parsed = parseForm(
      newBuyerSchema,
      form({ company: " Dutco ", country: "AE", status: "contacted", priority: "high", city: " Dubai ", state: "Dubai" }),
    );
    expect(parsed).toMatchObject({
      ok: true,
      data: { company: "Dutco", country: "AE", status: "contacted", priority: "high", email: "", city: "Dubai", state: "Dubai", location: "" },
    });
  });

  it("reads the WhatsApp number and the scam tick box, unticked by default", () => {
    const plain = parseForm(buyerSchema, form({ company: "Dutco", country: "AE" }));
    expect(plain).toMatchObject({ ok: true, data: { whatsapp: "", is_scam: false, scam_reason: "" } });
    const scam = parseForm(buyerSchema, form({ company: "Prestige", country: "ZA", whatsapp: " +27 63 000 ", is_scam: "on", scam_reason: " Lookalike domain " }));
    expect(scam).toMatchObject({ ok: true, data: { whatsapp: "+27 63 000", is_scam: true, scam_reason: "Lookalike domain" } });
    expect(companyWhatsapp({ whatsapp: " ", mobile: "+971 50" })).toBe("+971 50");
    expect(companyWhatsapp({ whatsapp: "+971 55", mobile: "+971 50" })).toBe("+971 55");
  });

  it("an existing buyer's details never carry a status, and a blank priority is null", () => {
    const parsed = parseForm(buyerSchema, form({ company: "Dutco", country: "AE", status: "onboarded", priority: "" }));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data).not.toHaveProperty("status");
      expect(parsed.data.priority).toBeNull();
    }
    expect(parseForm(buyerSchema, form({ company: "x", country: "IN", priority: "urgent" }))).toEqual({
      ok: false,
      errors: { priority: "Choose a priority" },
    });
  });

  it("reads the Type as a buyer type id, blank as none", () => {
    expect(parseForm(buyerSchema, form({ company: "Dutco", country: "AE" }))).toMatchObject({ ok: true, data: { buyer_type_id: null } });
    const id = "11111111-1111-4111-8111-11111111111A";
    expect(parseForm(buyerSchema, form({ company: "Dutco", country: "AE", buyer_type_id: id, buyer_type: " Road contractor " }))).toMatchObject({
      ok: true,
      data: { buyer_type_id: id.toLowerCase(), buyer_type: "Road contractor" },
    });
    expect(parseForm(buyerSchema, form({ company: "Dutco", country: "AE", buyer_type_id: "trader" }))).toEqual({
      ok: false,
      errors: { buyer_type_id: "Choose a type from the list" },
    });
  });

  it("a buyer type needs a name, and the order is a whole number", () => {
    expect(parseForm(buyerTypeSchema, form({ name: " Distributor ", sort_order: "" }))).toEqual({ ok: true, data: { name: "Distributor", sort_order: 0 } });
    expect(parseForm(buyerTypeSchema, form({ name: "", sort_order: "1.5" }))).toEqual({
      ok: false,
      errors: { name: "Enter a name", sort_order: "Enter a whole number, for example 10" },
    });
  });

  it("a note keeps the status only when it changed, and needs a note or a new status", () => {
    expect(parseInput(buyerNoteSchema, { status: "contacted", currentStatus: "contacted", body: " Called\r\nagain " })).toEqual({
      ok: true,
      data: { body: "Called\nagain", status: null, method: null },
    });
    expect(parseInput(buyerNoteSchema, { status: "onboarded", currentStatus: "quoted", body: "" })).toEqual({
      ok: true,
      data: { body: "", status: "onboarded", method: null },
    });
    // An old contact method is kept, but never moves the company status any more.
    expect(parseInput(buyerNoteSchema, { status: "not_contacted", currentStatus: "not_contacted", method: "call", body: "" })).toEqual({
      ok: true,
      data: { body: "", status: null, method: "call" },
    });
    expect(parseInput(buyerNoteSchema, { status: "in_discussion", currentStatus: "in_discussion", method: "whatsapp", body: "Sent photos" })).toEqual({
      ok: true,
      data: { body: "Sent photos", status: null, method: "whatsapp" },
    });
    expect(parseInput(buyerNoteSchema, { status: "quoted", currentStatus: "not_contacted", method: "call", body: "" })).toEqual({
      ok: true,
      data: { body: "", status: "quoted", method: "call" },
    });
    expect(parseInput(buyerNoteSchema, { status: "quoted", currentStatus: "quoted", method: "fax", body: "" }).ok).toBe(false);
    expect(parseInput(buyerNoteSchema, { status: "quoted", currentStatus: "quoted", body: "  " })).toEqual({
      ok: false,
      errors: { body: NOTE_EMPTY_MESSAGE },
    });
  });
});

describe("buyerNoteEditSchema", () => {
  it("keeps the status on the note as chosen, or none", () => {
    expect(parseInput(buyerNoteEditSchema, { status: "", currentStatus: "contacted", method: "", body: " Fixed typo " })).toEqual({
      ok: true,
      data: { body: "Fixed typo", status: null, method: null },
    });
    expect(parseInput(buyerNoteEditSchema, { status: "contacted", currentStatus: "contacted", method: "call", body: "" })).toEqual({
      ok: true,
      data: { body: "", status: "contacted", method: "call" },
    });
  });

  it("a contact method no longer moves a Not contacted buyer", () => {
    expect(parseInput(buyerNoteEditSchema, { status: "", currentStatus: "not_contacted", method: "call", body: "Spoke to purchase" })).toEqual({
      ok: true,
      data: { body: "Spoke to purchase", status: null, method: "call" },
    });
  });

  it("refuses an unknown status or method, and an empty note", () => {
    expect(parseInput(buyerNoteEditSchema, { status: "won", currentStatus: "", method: "", body: "x" }).ok).toBe(false);
    expect(parseInput(buyerNoteEditSchema, { status: "", currentStatus: "", method: "fax", body: "x" }).ok).toBe(false);
    expect(parseInput(buyerNoteEditSchema, { status: "", currentStatus: "contacted", method: "", body: " " })).toEqual({
      ok: false,
      errors: { body: NOTE_EMPTY_MESSAGE },
    });
  });
});

describe("buyer actions", () => {
  it.each([
    ["saveBuyer", () => saveBuyer(null, form({ company: "x", country: "IN", status: "contacted" }))],
    ["deleteBuyer", () => deleteBuyer(BUYER_ID)],
    ["addBuyerNote", () => addBuyerNote(BUYER_ID, { status: "contacted", currentStatus: "", body: "x" })],
    ["deleteBuyerNote", () => deleteBuyerNote(NOTE_ID)],
    ["updateBuyerNote", () => updateBuyerNote(NOTE_ID, { status: "", currentStatus: "", method: "call", body: "" })],
    ["addBuyerLog", () => addBuyerLog(BUYER_ID, { kind: "call", status: "answered", channel: "phone", body: "", date: "", followUpOn: "" })],
    ["updateBuyerLog", () => updateBuyerLog(NOTE_ID, { kind: "call", status: "answered", channel: "phone", body: "", date: "", followUpOn: "" })],
    ["deleteBuyerLog", () => deleteBuyerLog(NOTE_ID)],
    ["setCampaignReplied", () => setCampaignReplied(NOTE_ID, true)],
  ] as const)("%s sends a visitor to the login page and touches nothing", async (_name, run) => {
    const { queries } = createFakeSupabase({});
    requireAdmin.mockImplementation(() => {
      throw new Error("REDIRECT /admin/login");
    });
    await expect(run()).rejects.toThrow("REDIRECT /admin/login");
    expect(queries).toEqual([]);
  });

  it("creating a buyer inserts it and opens its page", async () => {
    const { queries } = fakeSupabase(() => ({ data: { id: BUYER_ID } }));
    await expect(saveBuyer(null, form({ company: "Dutco", country: "AE", status: "contacted" }))).rejects.toThrow(
      `REDIRECT /admin/buyers/${BUYER_ID}`,
    );
    expect(queries[0].table).toBe("wholesale_buyers");
    expect(opNames(queries[0])).toEqual(["insert", "select", "single"]);
    expect(queries[0].ops[0].args[0]).toMatchObject({ company: "Dutco", country: "AE", status: "contacted" });
    expect(revalidatePath).toHaveBeenCalledWith("/admin/buyers");
  });

  it("saving an existing buyer updates its details only and refreshes only the admin buyer pages", async () => {
    const { queries } = fakeSupabase();
    await expect(saveBuyer(null, form({ id: BUYER_ID, company: "Dutco", country: "AE", status: "onboarded" }))).resolves.toEqual({ ok: true });
    expect(opNames(queries[0])).toEqual(["update", "eq", "select"]);
    expect(queries[0].ops[0].args[0]).not.toHaveProperty("status");
    expect(revalidatePath.mock.calls).toEqual([["/admin/buyers"], [`/admin/buyers/${BUYER_ID}`]]);
  });

  it("saving a buyer that was deleted meanwhile says so", async () => {
    fakeSupabase(() => ({ data: [] }));
    const result = await saveBuyer(null, form({ id: BUYER_ID, company: "Dutco", country: "AE" }));
    expect(result).toMatchObject({ ok: false, errors: { form: expect.stringMatching(/no longer exists/) } });
  });

  it("a bad id is refused before the database is asked", async () => {
    const { queries } = fakeSupabase();
    expect(await deleteBuyer("nope")).toMatchObject({ ok: false });
    expect(await addBuyerNote("nope", { status: "contacted", currentStatus: "", body: "x" })).toMatchObject({ ok: false });
    expect(await saveBuyer(null, form({ id: "nope", company: "x", country: "IN" }))).toMatchObject({ ok: false });
    expect(queries).toEqual([]);
  });

  it("adding a note inserts it with the changed status", async () => {
    const { queries } = fakeSupabase();
    await expect(addBuyerNote(BUYER_ID, { status: "quoted", currentStatus: "contacted", body: "Sent prices" })).resolves.toEqual({ ok: true });
    expect(queries[0].table).toBe("wholesale_buyer_notes");
    expect(queries[0].ops[0].args[0]).toEqual({ buyer_id: BUYER_ID, body: "Sent prices", status: "quoted", method: null });
  });

  it("a note for a deleted buyer says the buyer is gone", async () => {
    fakeSupabase(() => ({ error: { code: "23503", message: "fk" } }));
    const result = await addBuyerNote(BUYER_ID, { status: "quoted", currentStatus: "quoted", body: "x" });
    expect(result).toMatchObject({ ok: false, errors: { form: expect.stringMatching(/no longer exists/) } });
  });

  it("deleting a note refreshes its buyer's page", async () => {
    const { queries } = fakeSupabase();
    await expect(deleteBuyerNote(NOTE_ID)).resolves.toEqual({ ok: true });
    expect(opNames(queries[0])).toEqual(["delete", "eq", "select"]);
    expect(revalidatePath).toHaveBeenCalledWith(`/admin/buyers/${BUYER_ID}`);
  });

  it("editing a note's text only updates the note and leaves the buyer alone", async () => {
    const { queries } = fakeSupabase((query) =>
      query.ops[0].name === "select" ? { data: { buyer_id: BUYER_ID, status: null } } : { data: [{ id: NOTE_ID }] },
    );
    await expect(updateBuyerNote(NOTE_ID, { status: "", currentStatus: "contacted", method: "", body: "New text" })).resolves.toEqual({ ok: true });
    expect(queries).toHaveLength(2);
    expect(opNames(queries[1])).toEqual(["update", "eq", "select"]);
    expect(queries[1].ops[0].args[0]).toEqual({ body: "New text", status: null, method: null });
    expect(revalidatePath).toHaveBeenCalledWith(`/admin/buyers/${BUYER_ID}`);
  });

  it("giving an old note a status moves the buyer to the newest note's status", async () => {
    let selects = 0;
    const { queries } = fakeSupabase((query) => {
      if (query.ops[0].name === "select") {
        selects += 1;
        return selects === 1 ? { data: { buyer_id: BUYER_ID, status: null } } : { data: [{ status: "contacted" }] };
      }
      return { data: [{ id: NOTE_ID }] };
    });
    await expect(updateBuyerNote(NOTE_ID, { status: "contacted", currentStatus: "not_contacted", method: "call", body: "Called" })).resolves.toEqual({ ok: true });
    expect(queries[1].ops[0].args[0]).toEqual({ body: "Called", status: "contacted", method: "call" });
    expect(queries[2].table).toBe("wholesale_buyer_notes");
    expect(opNames(queries[2])).toEqual(["select", "eq", "not", "order", "limit"]);
    expect(queries[3].table).toBe("wholesale_buyers");
    expect(queries[3].ops).toEqual([
      { name: "update", args: [{ status: "contacted" }] },
      { name: "eq", args: ["id", BUYER_ID] },
      { name: "neq", args: ["status", "contacted"] },
    ]);
  });

  it("editing a note that is gone says so", async () => {
    fakeSupabase(() => ({ data: null }));
    const result = await updateBuyerNote(NOTE_ID, { status: "", currentStatus: "", method: "", body: "x" });
    expect(result).toMatchObject({ ok: false, errors: { form: expect.stringMatching(/could not be found/) } });
    expect(await updateBuyerNote("nope", { status: "", currentStatus: "", method: "", body: "x" })).toMatchObject({ ok: false });
  });
});
