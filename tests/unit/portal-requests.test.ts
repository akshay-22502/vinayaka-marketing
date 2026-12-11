import { describe, expect, it } from "vitest";
import { parseInput } from "@/lib/admin/schemas";
import {
  OTHER_LOCATION,
  PORTAL_REQUEST_COLUMNS,
  portalRequestSchema,
  portalRequestStatusLabel,
  repeatDetails,
  requestMessage,
  requestTeamCountry,
} from "@/lib/portal/requests";

const LOCATION = "0b6a4c1e-8f2d-4c55-9a1b-2f3e4d5c6b7a";

describe("portal quote requests", () => {
  it("needs a product or some details", () => {
    expect(parseInput(portalRequestSchema, {}).ok).toBe(false);
    expect(parseInput(portalRequestSchema, { categories: "geogrid" }).ok).toBe(true);
    expect(parseInput(portalRequestSchema, { message: "Biaxial geogrid 30/30, 20,000 m²" }).ok).toBe(true);
  });

  it("keeps only slug-shaped categories, once each", () => {
    const parsed = parseInput(portalRequestSchema, { categories: ["geogrid", "geogrid", "Bad Slug!", "geotextile"] });
    expect(parsed.ok && parsed.data.categories).toEqual(["geogrid", "geotextile"]);
  });

  it("checks the delivery choice", () => {
    expect(parseInput(portalRequestSchema, { categories: "geogrid", location: LOCATION }).ok).toBe(true);
    expect(parseInput(portalRequestSchema, { categories: "geogrid", location: "somewhere" }).ok).toBe(false);
    expect(parseInput(portalRequestSchema, { categories: "geogrid", location: OTHER_LOCATION }).ok).toBe(false);
    expect(parseInput(portalRequestSchema, { categories: "geogrid", location: OTHER_LOCATION, other_location: "Mombasa port" }).ok).toBe(true);
  });

  it("only takes a quotation id shaped like one", () => {
    expect(parseInput(portalRequestSchema, { categories: "geogrid", from_quotation_id: "x" }).ok).toBe(false);
    expect(parseInput(portalRequestSchema, { categories: "geogrid", from_quotation_id: LOCATION }).ok).toBe(true);
  });

  it("sends UAE buyers to the UAE team and everyone else to India", () => {
    expect(requestTeamCountry("AE")).toBe("AE");
    expect(requestTeamCountry("IN")).toBe("IN");
    expect(requestTeamCountry("KE")).toBe("IN");
  });

  it("builds the saved message", () => {
    expect(requestMessage({ message: "20,000 m²", needed_by: "March 2027" }, "TTB-QT-261207-01")).toBe(
      "Same as quotation TTB-QT-261207-01, please quote again.\n\n20,000 m²\n\nNeeded by: March 2027",
    );
    expect(requestMessage({ message: "", needed_by: "" }, null)).toBe("");
  });

  it("prefills the products of an earlier quotation", () => {
    expect(
      repeatDetails([
        { product_name: "Biaxial geogrid", grade: "BX 30/30", quantity_sqm: "20000" },
        { product_name: "Non-woven geotextile", grade: "", quantity_sqm: 0 },
      ]),
    ).toBe("Biaxial geogrid - BX 30/30: 20,000 m²\nNon-woven geotextile");
  });

  it("shows statuses in the buyer's words and never reads admin notes", () => {
    expect(portalRequestStatusLabel("new")).toBe("Received");
    expect(portalRequestStatusLabel("quoted")).toBe("Quoted");
    expect(portalRequestStatusLabel("weird")).toBe("Received");
    expect(PORTAL_REQUEST_COLUMNS).not.toContain("admin_notes");
    expect(PORTAL_REQUEST_COLUMNS).not.toContain("ip_hash");
  });
});
