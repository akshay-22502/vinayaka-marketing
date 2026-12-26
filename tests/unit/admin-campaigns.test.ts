import { describe, expect, it } from "vitest";
import {
  SAMPLE_MERGE_VALUES,
  SUPPLIER_COUNTRY_LINES,
  campaignAudienceText,
  campaignBuyerCountries,
  campaignCountryLabel,
  campaignFormInput,
  campaignSchema,
  ccRecipients,
  emailRecipients,
  fillMergeTags,
  firstEmail,
  firstName,
  htmlToText,
  mergeValuesFor,
  parseCcKeys,
  splitAudience,
  supplierAsAudience,
  templateSchema,
  unknownMergeTags,
  type AudienceBuyer,
  type RecipientPerson,
} from "@/lib/admin/campaigns";
import { parseInput } from "@/lib/admin/schemas";

// Email campaigns: merge tags, who a campaign reaches, and the form schemas. The database side
// (RLS, unsubscribe) is in tests/db/rls.test.ts.

function buyer(overrides: Partial<AudienceBuyer>): AudienceBuyer {
  return {
    id: "b1",
    company: "Acme Infra",
    country: "IN",
    status: "not_contacted",
    contact_person: "",
    email: "buy@acme.example",
    city: "Jaipur",
    email_opt_out: false,
    unsubscribe_token: "11111111-1111-4111-8111-111111111111",
    ...overrides,
  };
}

describe("firstName", () => {
  it("takes the first word of a contact, without titles or roles", () => {
    expect(firstName("Ram Kumar (CEO)")).toBe("Ram");
    expect(firstName("Mr. Vikas Sharma")).toBe("Vikas");
    expect(firstName("Ajit (Owner)")).toBe("Ajit");
  });
  it('falls back to "there" when there is no usable name', () => {
    expect(firstName("")).toBe("there");
    expect(firstName("(Purchase dept)")).toBe("there");
    expect(firstName("info@x.com")).toBe("there");
  });
});

describe("firstEmail", () => {
  it("finds the first valid address in the field", () => {
    expect(firstEmail("sales@a.ae")).toBe("sales@a.ae");
    expect(firstEmail("sales@a.ae, info@a.ae")).toBe("sales@a.ae");
    expect(firstEmail("mailto:info@a.ae")).toBe("info@a.ae");
  });
  it("returns null without one", () => {
    expect(firstEmail("")).toBeNull();
    expect(firstEmail("not an email")).toBeNull();
  });
});

describe("fillMergeTags", () => {
  it("fills known tags, escaping values in HTML but not in the subject", () => {
    const values = { ...SAMPLE_MERGE_VALUES, company: "R&D <Infra>" };
    expect(fillMergeTags("<p>{{company}}</p>", values, { html: true })).toBe("<p>R&#38;D &#60;Infra&#62;</p>");
    expect(fillMergeTags("For {{ company }}", values, { html: false })).toBe("For R&D <Infra>");
  });
  it("leaves unknown tags as written, and reports them", () => {
    expect(fillMergeTags("Hi {{frist_name}}", SAMPLE_MERGE_VALUES, { html: true })).toBe("Hi {{frist_name}}");
    expect(unknownMergeTags("{{first_name}} {{frist_name}} {{company}}")).toEqual(["{{frist_name}}"]);
  });
  it("builds per-buyer values with the country sentence and unsubscribe link", () => {
    const values = mergeValuesFor(buyer({ country: "AE", contact_person: "Rohit" }), "https://www.terratechbharat.com");
    expect(values.first_name).toBe("Rohit");
    expect(values.country_line).toMatch(/UAE/);
    expect(values.unsubscribe_url).toBe("https://www.terratechbharat.com/unsubscribe?t=11111111-1111-4111-8111-111111111111");
  });
});

describe("Africa buyers and campaigns", () => {
  it("gives African buyers a shipping sentence that names their country", () => {
    expect(mergeValuesFor(buyer({ country: "KE" }), "https://x").country_line).toBe("For projects in Kenya, we ship from India to your nearest port.");
    expect(mergeValuesFor(buyer({ country: "ZA" }), "https://x").country_line).toMatch(/South Africa/);
    expect(mergeValuesFor(buyer({ country: "IN" }), "https://x").country_line).toMatch(/Ahmedabad/);
  });
  it("maps a campaign country to the buyer countries it reaches", () => {
    expect(campaignBuyerCountries(null)).toBeNull();
    expect(campaignBuyerCountries("AE")).toEqual(["AE"]);
    expect(campaignBuyerCountries("AF")).toEqual([
      "KE", "NG", "TZ", "ET", "GH", "ZA", "EG", "UG",
      "ZM", "ZW", "MZ", "NA", "BW", "AO", "CD", "RW", "MA", "DZ", "CI", "SN", "CM",
    ]);
    expect(campaignCountryLabel(null)).toBe("All countries");
    expect(campaignCountryLabel("AF")).toBe("Africa (all countries)");
    expect(campaignCountryLabel("NG")).toBe("Nigeria");
  });
  it("a campaign accepts Africa and single African countries, not unknown codes", () => {
    for (const [country, ok] of [["AF", true], ["GH", true], ["XX", false]] as const) {
      const form = new FormData();
      form.set("name", "Africa intro");
      form.set("country", country);
      form.append("buyer_statuses", "not_contacted");
      expect(parseInput(campaignSchema, campaignFormInput(form)).ok).toBe(ok);
    }
  });
});

describe("splitAudience", () => {
  it("separates buyers already emailed, unsubscribed and without an address", () => {
    const audience = splitAudience(
      [
        buyer({ id: "ready" }),
        buyer({ id: "sent" }),
        buyer({ id: "out", email_opt_out: true }),
        buyer({ id: "none", email: "" }),
      ],
      new Set(["sent"]),
    );
    expect(audience.ready.map((b) => b.id)).toEqual(["ready"]);
    expect(audience.alreadySent.map((b) => b.id)).toEqual(["sent"]);
    expect(audience.optedOut.map((b) => b.id)).toEqual(["out"]);
    expect(audience.noEmail.map((b) => b.id)).toEqual(["none"]);
    expect(audience.emailedToday).toEqual([]);
  });

  it("holds back buyers, or addresses, that had any email from us in the last 24 hours", () => {
    const audience = splitAudience(
      [buyer({ id: "ready", email: "a@example.com" }), buyer({ id: "today" }), buyer({ id: "same-inbox", email: "Shared@Example.com" })],
      new Set(),
      { buyerIds: new Set(["today"]), emails: new Set(["shared@example.com"]) },
    );
    expect(audience.ready.map((b) => b.id)).toEqual(["ready"]);
    expect(audience.emailedToday.map((b) => b.id)).toEqual(["today", "same-inbox"]);
  });
});

describe("schemas", () => {
  it("a template must keep an unsubscribe link", () => {
    const bad = parseInput(templateSchema, { name: "A", subject: "S", html: "<p>Hi</p>" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.html).toMatch(/unsubscribe/);
    expect(parseInput(templateSchema, { name: "A", subject: "S", html: '<a href="{{unsubscribe_url}}">x</a>' }).ok).toBe(true);
  });

  it("a campaign takes ticked statuses and a blank country as both", () => {
    const form = new FormData();
    form.set("name", "UAE intro");
    form.set("country", "");
    form.append("buyer_statuses", "not_contacted");
    form.append("buyer_statuses", "contacted");
    const parsed = parseInput(campaignSchema, campaignFormInput(form));
    expect(parsed).toEqual({ ok: true, data: { name: "UAE intro", audience: "buyers", supplier_country: null, country: null, buyer_statuses: ["not_contacted", "contacted"], follows_campaign_id: null, only_new: false, skip_replied: false, notes: "" } });
  });

  it("a campaign can follow another, go only to new buyers and skip replied ones", () => {
    const form = new FormData();
    form.set("name", "2. Grade guide");
    form.append("buyer_statuses", "not_contacted");
    form.set("follows_campaign_id", "11111111-1111-4111-8111-11111111111A");
    form.set("only_new", "on");
    form.set("skip_replied", "on");
    const parsed = parseInput(campaignSchema, campaignFormInput(form));
    expect(parsed.ok && parsed.data).toMatchObject({ follows_campaign_id: "11111111-1111-4111-8111-11111111111a", only_new: true, skip_replied: true });
    form.set("follows_campaign_id", "not-an-id");
    expect(parseInput(campaignSchema, campaignFormInput(form)).ok).toBe(false);
  });

  it("a campaign needs at least one known status", () => {
    const form = new FormData();
    form.set("name", "x");
    const parsed = parseInput(campaignSchema, campaignFormInput(form));
    expect(parsed.ok).toBe(false);
    form.append("buyer_statuses", "won");
    expect(parseInput(campaignSchema, campaignFormInput(form)).ok).toBe(false);
  });
});

describe("htmlToText", () => {
  it("keeps the words, list items and link targets, and drops styles and the hidden preheader", () => {
    const text = htmlToText(
      '<html><head><style>p{}</style></head><body><div style="display:none;">preheader</div><p>Hi &amp; welcome</p><ul><li>Geogrid</li></ul><p><a href="https://x.test/quote">our quote form</a> or <a href="tel:+91">+91</a></p></body></html>',
    );
    expect(text).not.toMatch(/preheader|p\{\}/);
    expect(text).toContain("Hi & welcome");
    expect(text).toContain("- Geogrid");
    expect(text).toContain("our quote form (https://x.test/quote)");
    expect(text).toContain("+91");
  });
});

describe("supplier campaigns", () => {
  it("a supplier campaign needs no buyer statuses and keeps its supplier country", () => {
    const form = new FormData();
    form.set("name", "China sourcing");
    form.set("audience", "suppliers");
    form.set("supplier_country", " China ");
    form.set("country", "AE");
    const parsed = parseInput(campaignSchema, campaignFormInput(form));
    expect(parsed).toEqual({
      ok: true,
      data: { name: "China sourcing", audience: "suppliers", supplier_country: "China", country: null, buyer_statuses: ["not_contacted"], follows_campaign_id: null, only_new: false, skip_replied: true, notes: "" },
    });
  });

  it("a buyer campaign ignores the supplier country", () => {
    const form = new FormData();
    form.set("name", "x");
    form.set("supplier_country", "China");
    form.append("buyer_statuses", "contacted");
    const parsed = parseInput(campaignSchema, campaignFormInput(form));
    expect(parsed.ok && parsed.data.supplier_country).toBe(null);
    expect(parsed.ok && parsed.data.audience).toBe("buyers");
  });

  it("describes the audience", () => {
    const labels = { not_contacted: "Not contacted" } as Record<string, string> as never;
    expect(campaignAudienceText({ audience: "suppliers", country: null, supplier_country: "India", buyer_statuses: [] }, labels)).toBe("Suppliers · India");
    expect(campaignAudienceText({ audience: "suppliers", country: null, supplier_country: null, buyer_statuses: [] }, labels)).toBe("Suppliers · All countries");
    expect(campaignAudienceText({ audience: "buyers", country: "IN", buyer_statuses: ["not_contacted"] }, labels)).toBe("India · Not contacted");
  });

  it("asks Indian suppliers for delivered prices and others for FOB/CIF", () => {
    const supplier = supplierAsAudience({
      id: "s1",
      company: "Shandong Example Co.",
      country: "China",
      contact_person: "Mr. Allen",
      email: "sales@example.cn",
      city: "Taian",
      email_opt_out: false,
      unsubscribe_token: "22222222-2222-4222-8222-222222222222",
    });
    const values = mergeValuesFor(supplier, "https://site.example", "suppliers");
    expect(values.country_line).toBe(SUPPLIER_COUNTRY_LINES.abroad);
    expect(values.first_name).toBe("Allen");
    expect(values.unsubscribe_url).toBe("https://site.example/unsubscribe?t=22222222-2222-4222-8222-222222222222");
    expect(mergeValuesFor({ ...supplier, country: "india" }, "https://site.example", "suppliers").country_line).toBe(SUPPLIER_COUNTRY_LINES.india);
  });
});

describe("emailRecipients", () => {
  const person = (over: Partial<RecipientPerson>): RecipientPerson => ({
    id: "p1", title: "", name: "Someone", position: "", email: "", is_primary: false, ...over,
  });

  it("lists the company email first, then people with an email, main contact first", () => {
    const list = emailRecipients({ email: "info@acme.com", contact_person: "Mr. Ravi Shah" }, [
      person({ id: "b", name: "Zara Khan", email: "zara@acme.com" }),
      person({ id: "c", name: "No Email" }),
      person({ id: "a", title: "Mr.", name: "Ravi Shah", position: "Purchase Manager", email: "mailto:ravi@acme.com", is_primary: true }),
    ]);
    expect(list).toEqual([
      { key: "company", label: "Company email", email: "info@acme.com", contactPerson: "Mr. Ravi Shah" },
      { key: "a", label: "Mr. Ravi Shah, Purchase Manager (main contact)", email: "ravi@acme.com", contactPerson: "Mr. Ravi Shah" },
      { key: "b", label: "Zara Khan", email: "zara@acme.com", contactPerson: "Zara Khan" },
    ]);
  });

  it("works when the company itself has no email", () => {
    const list = emailRecipients({ email: "", contact_person: "" }, [person({ id: "x", name: "Amit", email: "amit@x.in" })]);
    expect(list.map((entry) => entry.key)).toEqual(["x"]);
    expect(firstName(list[0]!.contactPerson)).toBe("Amit");
  });
});

describe("ccRecipients and parseCcKeys", () => {
  const P1 = "11111111-1111-4111-8111-111111111111";
  const P2 = "22222222-2222-4222-8222-222222222222";
  const P3 = "33333333-3333-4333-8333-333333333333";
  const list = [
    { key: "company", label: "Company email", email: "info@acme.com", contactPerson: "" },
    { key: P1, label: "Ravi", email: "ravi@acme.com", contactPerson: "Ravi" },
    { key: P2, label: "Zara", email: "zara@acme.com", contactPerson: "Zara" },
    { key: P3, label: "Same as company", email: "INFO@acme.com", contactPerson: "X" },
  ];

  it("keeps chosen people in company order, without the main recipient or repeated addresses", () => {
    expect(ccRecipients(list, P1, [P2, P1, "company"]).map((entry) => entry.key)).toEqual(["company", P2]);
    expect(ccRecipients(list, "company", [P3, P2]).map((entry) => entry.key)).toEqual([P2]);
    expect(ccRecipients(list, P1, ["44444444-4444-4444-8444-444444444444"])).toEqual([]);
  });

  it("reads ?cc= and drops anything that is not a key", () => {
    expect(parseCcKeys(`company,${P1},bad,${P1}, ${P2}`)).toEqual(["company", P1, P2]);
    expect(parseCcKeys(undefined)).toEqual([]);
    expect(parseCcKeys("")).toEqual([]);
  });
});
