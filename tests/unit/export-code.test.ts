import { describe, expect, it } from "vitest";
import { describeExport, exportCodeHref, safeExportNext } from "@/lib/admin/export-code-paths";
import { exportCodeHash } from "@/lib/admin/export-code";
import { hashCode } from "@/lib/admin/login-code";

// The pure parts of the export code step. Storing and checking codes is in tests/db/admin-security.test.ts.

describe("safeExportNext", () => {
  it("keeps our export routes with their filters", () => {
    expect(safeExportNext("/admin/buyers/export?country=IN&format=xlsx")).toBe("/admin/buyers/export?country=IN&format=xlsx");
    expect(safeExportNext("/admin/suppliers/export?format=pdf")).toBe("/admin/suppliers/export?format=pdf");
  });

  it("refuses anything else, so the page cannot send anyone elsewhere", () => {
    for (const raw of [
      undefined,
      ["/admin/buyers/export"],
      "",
      "https://evil.example/admin/buyers/export",
      "//evil.example/admin/buyers/export",
      "/\\evil.example/admin/buyers/export",
      "/admin/buyers",
      "/admin/quotations/1/pdf",
      "/admin/buyers/export/../../login",
      "admin/buyers/export",
    ]) {
      expect(safeExportNext(raw)).toBeNull();
    }
  });
});

describe("export code page", () => {
  it("names the download", () => {
    expect(describeExport("/admin/buyers/export?format=xlsx")).toBe("buyers list as Excel");
    expect(describeExport("/admin/suppliers/export?format=pdf")).toBe("suppliers list as PDF");
  });

  it("links back to the same export", () => {
    const href = exportCodeHref("/admin/buyers/export?q=a b&format=xlsx");
    expect(href.startsWith("/admin/export-code?next=")).toBe(true);
    expect(safeExportNext(new URL(href, "https://x.test").searchParams.get("next"))).toBe("/admin/buyers/export?q=a%20b&format=xlsx");
  });

  it("stores export codes under a different hash from sign-in codes", () => {
    expect(exportCodeHash("s", "123456")).toMatch(/^[0-9a-f]{64}$/);
    expect(exportCodeHash("s", "123456")).not.toBe(hashCode("s", "123456"));
  });
});
