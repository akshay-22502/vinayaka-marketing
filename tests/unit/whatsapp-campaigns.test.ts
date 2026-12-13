import { describe, expect, it } from "vitest";
import {
  DEFAULT_WHATSAPP_MESSAGE,
  fillWhatsappMessage,
  splitWhatsappAudience,
  unknownWhatsappTags,
  whatsappCampaignFormInput,
  whatsappCampaignSchema,
  whatsappLink,
  whatsappNumber,
} from "@/lib/admin/whatsapp";
import { allowedPaths, parseAccess } from "@/lib/admin/access";

describe("whatsappNumber", () => {
  it("keeps numbers written with a country code", () => {
    expect(whatsappNumber("+254 735 962 626", "KE")).toBe("254735962626");
    expect(whatsappNumber("+86 186 5338 8328 (WhatsApp)", "China")).toBe("8618653388328");
    expect(whatsappNumber("0091 98765 43210", "IN")).toBe("919876543210");
  });

  it("adds the country code to national numbers", () => {
    expect(whatsappNumber("8875014165 (sales)", "IN")).toBe("918875014165");
    expect(whatsappNumber("050 123 4567", "AE")).toBe("971501234567");
    expect(whatsappNumber("98765 43210", "India")).toBe("919876543210");
    expect(whatsappNumber("919876543210", "IN")).toBe("919876543210");
  });

  it("prefers the number labelled WhatsApp, else the first one", () => {
    expect(whatsappNumber("+91 73000 02046, WhatsApp 96940 91324", "IN")).toBe("919694091324");
    expect(whatsappNumber("+91 73000 02046 / +91 99999 88888", "IN")).toBe("917300002046");
  });

  it("gives null for blanks, toll-free and unknown countries", () => {
    expect(whatsappNumber("", "IN")).toBeNull();
    expect(whatsappNumber("[mobile]", "IN")).toBeNull();
    expect(whatsappNumber("800 337378", "AE")).toBeNull();
    expect(whatsappNumber("0800 192 783", "ZA")).toBeNull();
    expect(whatsappNumber("+971 800 4444", "AE")).toBeNull();
    expect(whatsappNumber("12345", "IN")).toBeNull();
    expect(whatsappNumber("98765 43210", "Atlantis")).toBeNull();
  });
});

describe("messages", () => {
  it("fills merge tags and leaves unknown ones", () => {
    const text = fillWhatsappMessage("Hi {{first_name}} at {{company}} {{frist}}", { first_name: "Ravi", company: "Shree Infra", city: "" });
    expect(text).toBe("Hi Ravi at Shree Infra {{frist}}");
    expect(unknownWhatsappTags("Hi {{first_name}} {{frist}}")).toEqual(["{{frist}}"]);
    expect(unknownWhatsappTags(DEFAULT_WHATSAPP_MESSAGE)).toEqual([]);
  });

  it("builds a wa.me link with the message", () => {
    expect(whatsappLink("919876543210", "Hi & bye")).toBe("https://wa.me/919876543210?text=Hi%20%26%20bye");
  });
});

describe("splitWhatsappAudience", () => {
  const member = (id: string, whatsapp: string, mobile = "") => ({ id, company: `Co ${id}`, country: "IN", contact_person: "Mr. Ravi Shah", city: "Surat", whatsapp, mobile });

  it("splits into ready, no number and done, using mobile when WhatsApp is blank", () => {
    const audience = splitWhatsappAudience(
      [member("a", "98765 43210"), member("b", "", "+91 99999 88888"), member("c", ""), member("d", "98765 43211")],
      new Set(["d"]),
      "Hello {{first_name}} from {{company}}",
    );
    expect(audience.ready.map((m) => [m.id, m.number])).toEqual([
      ["a", "919876543210"],
      ["b", "919999988888"],
    ]);
    expect(audience.ready[0].text).toBe("Hello Ravi from Co a");
    expect(audience.ready[0].link).toContain("https://wa.me/919876543210?text=Hello%20Ravi");
    expect(audience.noNumber.map((m) => m.id)).toEqual(["c"]);
    expect(audience.done.map((m) => m.id)).toEqual(["d"]);
  });
});

describe("whatsappCampaignSchema", () => {
  it("reads the form", () => {
    const form = new FormData();
    form.set("name", "UAE contractors");
    form.set("audience", "buyers");
    form.set("country", "AE");
    form.append("buyer_statuses", "not_contacted");
    form.set("message", "Hello {{first_name}}");
    const parsed = whatsappCampaignSchema.safeParse(whatsappCampaignFormInput(form));
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data).toMatchObject({ country: "AE", supplier_country: null, buyer_statuses: ["not_contacted"] });
  });

  it("reads ticked buyer types, and none for supplier campaigns", () => {
    const id = "6f1c1a2e-0000-4000-8000-000000000001";
    const form = new FormData();
    form.set("name", "Contractors");
    form.append("buyer_statuses", "not_contacted");
    form.append("buyer_type_ids", id.toUpperCase());
    form.append("buyer_type_ids", id);
    form.set("message", "Hi");
    const parsed = whatsappCampaignSchema.safeParse(whatsappCampaignFormInput(form));
    expect(parsed.success && parsed.data.buyer_type_ids).toEqual([id]);
    form.set("audience", "suppliers");
    const suppliers = whatsappCampaignSchema.safeParse(whatsappCampaignFormInput(form));
    expect(suppliers.success && suppliers.data.buyer_type_ids).toEqual([]);
    form.set("audience", "buyers");
    form.append("buyer_type_ids", "not-an-id");
    expect(whatsappCampaignSchema.safeParse(whatsappCampaignFormInput(form)).success).toBe(false);
  });

  it("needs a message", () => {
    const form = new FormData();
    form.set("name", "X");
    form.append("buyer_statuses", "not_contacted");
    form.set("message", "  ");
    expect(whatsappCampaignSchema.safeParse(whatsappCampaignFormInput(form)).success).toBe(false);
  });
});

describe("menu", () => {
  it("shows WhatsApp campaigns with the Campaigns section", () => {
    const access = parseAccess("u", { super: false, name: "A", countries: null, sections: { campaigns: 1 } });
    expect(allowedPaths(access)).toEqual(["/admin", "/admin/campaigns", "/admin/whatsapp"]);
  });
});
