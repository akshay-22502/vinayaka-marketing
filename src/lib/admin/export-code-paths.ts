// The pure parts of the export code step (no server-only imports), so pages, routes and unit
// tests can share them. The code itself is in export-code.ts.

/** Where an export without a live unlock is sent to type its code. */
export const EXPORT_CODE_PATH = "/admin/export-code";

/** The downloads that need an export code: path and what to call it on the screen and in the email. */
const EXPORTS: Record<string, string> = {
  "/admin/buyers/export": "buyers list",
  "/admin/suppliers/export": "suppliers list",
};

/**
 * The export address to go back to after the code, or null when `raw` is not one of our
 * export routes (so the page can never be used to send someone elsewhere).
 */
export function safeExportNext(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return null;
  let url: URL;
  try {
    url = new URL(raw, "https://admin.invalid");
  } catch {
    return null;
  }
  if (url.origin !== "https://admin.invalid" || !(url.pathname in EXPORTS)) return null;
  return `${url.pathname}${url.search}`;
}

/** "buyers list as Excel", for the code page and the email. */
export function describeExport(next: string): string {
  const url = new URL(next, "https://admin.invalid");
  const what = EXPORTS[url.pathname] ?? "data";
  const format = url.searchParams.get("format");
  return format === "xlsx" ? `${what} as Excel` : format === "pdf" ? `${what} as PDF` : what;
}

/** The code page for this export. */
export function exportCodeHref(next: string): string {
  return `${EXPORT_CODE_PATH}?${new URLSearchParams({ next }).toString()}`;
}
