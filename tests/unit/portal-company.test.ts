import { describe, expect, it } from "vitest";
import { parseInput } from "@/lib/admin/schemas";
import { companyDetailsSchema, deliveryLocationSchema, locationLine, taxIdLabel } from "@/lib/portal/company";

const PORT = "0b9f5c1e-3d2a-4f6b-8c7d-1e2f3a4b5c6d";

describe("delivery locations", () => {
  it("a port needs the port picked", () => {
    const bad = parseInput(deliveryLocationSchema, { kind: "port" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.port_id).toBe("Choose the port");
    const good = parseInput(deliveryLocationSchema, { kind: "port", port_id: PORT, is_default: "on" });
    expect(good.ok && good.data.is_default).toBe(true);
  });

  it("a site needs a name and an address", () => {
    const bad = parseInput(deliveryLocationSchema, { kind: "site", name: " " });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errors.name).toMatch(/Give the site a name/);
      expect(bad.errors.address).toBe("Enter the site address");
    }
    const good = parseInput(deliveryLocationSchema, { kind: "site", name: "Package 3", address: "Km 42, NH-48\r\nVadodara" });
    expect(good.ok && good.data.address).toBe("Km 42, NH-48\nVadodara");
    expect(good.ok && good.data.is_default).toBe(false);
  });

  it("refuses an unknown kind", () => {
    expect(parseInput(deliveryLocationSchema, { kind: "airport", name: "x" }).ok).toBe(false);
  });

  it("reads as one line", () => {
    expect(locationLine({ kind: "port", name: "Mombasa", city: "", country: "Kenya" })).toBe("Mombasa, Kenya (port)");
    expect(locationLine({ kind: "site", name: "Package 3", city: "Vadodara", country: "India" })).toBe("Package 3, Vadodara, India");
  });
});

describe("company details", () => {
  it("keeps only the fields a buyer may change, within limits", () => {
    const parsed = parseInput(companyDetailsSchema, { legal_name: " Shree Infra Pvt Ltd ", tax_id: "24ABCDE1234F1Z5", status: "onboarded" });
    expect(parsed.ok && parsed.data).toEqual({ legal_name: "Shree Infra Pvt Ltd", tax_id: "24ABCDE1234F1Z5", billing_address: "", phone: "", website: "" });
    expect(parseInput(companyDetailsSchema, { tax_id: "x".repeat(61) }).ok).toBe(false);
  });

  it("names the tax number the local way", () => {
    expect(taxIdLabel("IN")).toBe("GSTIN");
    expect(taxIdLabel("AE")).toBe("TRN (VAT number)");
    expect(taxIdLabel("KE")).toBe("Tax / VAT number");
  });
});
