import { describe, expect, it } from "vitest";
import {
  SAMPLE_MERGE_VALUES,
  campaignBuyerCountries,
  campaignCountryLabel,
  campaignFormInput,
  campaignSchema,
  fillMergeTags,
  firstEmail,
  firstName,
  htmlToText,
  mergeValuesFor,
  splitAudience,
  templateSchema,
  unknownMergeTags,
  type AudienceBuyer,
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
    expect(campaignBuyerCountries("AF")).toEqual(["KE", "NG", "TZ", "ET", "GH", "ZA", "EG", "UG"]);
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
    expect(parsed).toEqual({ ok: true, data: { name: "UAE intro", country: null, buyer_statuses: ["not_contacted", "contacted"], notes: "" } });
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
