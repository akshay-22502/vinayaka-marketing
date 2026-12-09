import { describe, expect, it } from "vitest";
import { dataCodeHash } from "@/lib/admin/data-code";
import { dataCodeHref, pageHref, safeDataTarget } from "@/lib/admin/data-code-paths";
import { hashCode } from "@/lib/admin/login-code";

// The pure parts of the data code step. Storing and checking codes is in tests/db/admin-security.test.ts.

describe("safeDataTarget", () => {
  it("knows the lists and their downloads, with their filters", () => {
    expect(safeDataTarget("/admin/buyers?country=IN")).toEqual({ next: "/admin/buyers?country=IN", purpose: "lists", what: "buyers list" });
    expect(safeDataTarget("/admin/suppliers")).toEqual({ next: "/admin/suppliers", purpose: "lists", what: "suppliers list" });
    expect(safeDataTarget("/admin/buyers/export?country=IN&format=xlsx")).toEqual({
      next: "/admin/buyers/export?country=IN&format=xlsx",
      purpose: "export",
      what: "buyers list as Excel",
    });
    expect(safeDataTarget("/admin/suppliers/export?format=pdf")?.what).toBe("suppliers list as PDF");
  });

  it("refuses anything else, so the page cannot send anyone elsewhere", () => {
    for (const raw of [
      undefined,
      ["/admin/buyers"],
      "",
      "https://evil.example/admin/buyers",
      "//evil.example/admin/buyers",
      "/\\evil.example/admin/buyers",
      "/admin/buyers/123",
      "/admin/quotations/1/pdf",
      "/admin/buyers/export/../../login",
      "admin/buyers",
    ]) {
      expect(safeDataTarget(raw)).toBeNull();
    }
  });
});

describe("data code links", () => {
  it("come back to the same address", () => {
    const href = dataCodeHref("/admin/buyers/export?q=a b&format=xlsx");
    expect(href.startsWith("/admin/data-code?next=")).toBe(true);
    expect(safeDataTarget(new URL(href, "https://x.test").searchParams.get("next"))?.next).toBe("/admin/buyers/export?q=a%20b&format=xlsx");
  });

  it("rebuild a page's address from its search params", () => {
    expect(pageHref("/admin/buyers", {})).toBe("/admin/buyers");
    expect(pageHref("/admin/buyers", { country: "IN", has: ["email", "phone"], q: undefined })).toBe("/admin/buyers?country=IN&has=email&has=phone");
  });

  it("store each purpose under a different hash, and never a sign-in code's", () => {
    expect(dataCodeHash("export", "s", "123456")).toMatch(/^[0-9a-f]{64}$/);
    expect(dataCodeHash("export", "s", "123456")).not.toBe(dataCodeHash("lists", "s", "123456"));
    expect(dataCodeHash("lists", "s", "123456")).not.toBe(hashCode("s", "123456"));
  });
});
