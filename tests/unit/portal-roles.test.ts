import { describe, expect, it } from "vitest";
import { cleanPortalEmail, isPortalRole, portalCan, PORTAL_ROLES } from "@/lib/portal/roles";

describe("portal roles", () => {
  it("only the owner manages the team and company details", () => {
    for (const role of PORTAL_ROLES) {
      expect(portalCan(role, "manage_team")).toBe(role === "owner");
      expect(portalCan(role, "edit_company")).toBe(role === "owner");
    }
  });

  it("everyone can view quotes; only owners and buyers act on them or ask for quotes", () => {
    for (const role of PORTAL_ROLES) {
      expect(portalCan(role, "view_quotes")).toBe(true);
      expect(portalCan(role, "act_on_quotes")).toBe(role === "owner" || role === "buyer");
      expect(portalCan(role, "request_quotes")).toBe(role === "owner" || role === "buyer");
    }
  });

  it("invoices are for owners and accounts", () => {
    expect(PORTAL_ROLES.filter((role) => portalCan(role, "view_invoices"))).toEqual(["owner", "accounts"]);
  });

  it("unknown roles can do nothing", () => {
    expect(isPortalRole("admin")).toBe(false);
    expect(portalCan("admin", "view_quotes")).toBe(false);
  });
});

describe("cleanPortalEmail", () => {
  it("trims and lower-cases a real address", () => {
    expect(cleanPortalEmail("  Ravi.K@Example.COM ")).toBe("ravi.k@example.com");
    expect(cleanPortalEmail("name+portal@gmail.com")).toBe("name+portal@gmail.com");
  });

  it("rejects anything else", () => {
    for (const bad of ["", "no-at.example.com", "a@b", "a b@example.com", "<a@example.com>", "a@example.com, b@example.com", 42, null]) {
      expect(cleanPortalEmail(bad)).toBeNull();
    }
  });
});
