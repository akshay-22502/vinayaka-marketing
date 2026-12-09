// The pure parts of the data code step (no server-only imports), so pages, routes and unit tests
// can share them. The code itself is in data-code.ts.

/** Where a list or export without a live unlock is sent to type its code. */
export const DATA_CODE_PATH = "/admin/data-code";

/** What a code unlocks: opening the Buyers/Suppliers lists, or downloading them. */
export type DataPurpose = "lists" | "export";

/** The pages and downloads that need a code: what they unlock, and what to call them. */
const TARGETS: Record<string, { purpose: DataPurpose; what: string }> = {
  "/admin/buyers": { purpose: "lists", what: "buyers list" },
  "/admin/suppliers": { purpose: "lists", what: "suppliers list" },
  "/admin/buyers/export": { purpose: "export", what: "buyers list" },
  "/admin/suppliers/export": { purpose: "export", what: "suppliers list" },
};

export type DataTarget = { next: string; purpose: DataPurpose; what: string };

/**
 * The address to go back to after the code, with what it unlocks, or null when `raw` is not one
 * of our gated pages (so the code page can never be used to send someone elsewhere).
 */
export function safeDataTarget(raw: unknown): DataTarget | null {
  if (typeof raw !== "string" || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return null;
  let url: URL;
  try {
    url = new URL(raw, "https://admin.invalid");
  } catch {
    return null;
  }
  const target = TARGETS[url.pathname];
  if (url.origin !== "https://admin.invalid" || !target) return null;
  const format = url.searchParams.get("format");
  const what =
    target.purpose === "lists" ? target.what : format === "xlsx" ? `${target.what} as Excel` : format === "pdf" ? `${target.what} as PDF` : target.what;
  return { next: `${url.pathname}${url.search}`, purpose: target.purpose, what };
}

/** The code page for this address. */
export function dataCodeHref(next: string): string {
  return `${DATA_CODE_PATH}?${new URLSearchParams({ next }).toString()}`;
}

/** A page's own address from its path and search params, for coming back after the code. */
export function pageHref(path: string, searchParams: Record<string, string | string[] | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) params.append(key, item);
  }
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}
