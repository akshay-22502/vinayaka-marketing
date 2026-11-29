// Campaign tracking. Links to our own site in campaign emails get UTM tags, so Google Analytics
// counts those visits under the campaign, and the site remembers the campaign a visitor came from,
// so a quote request they send later says which email brought them.
//
// This file ships to the browser (the quote form and the site frame use it), so it must not import
// anything server-only.

import { slugify, truncateSlug } from "@/lib/slug";

/** Longest source we keep; the database refuses longer. */
export const SOURCE_MAX = 120;

/** Where the browser keeps the campaign a visitor arrived from. */
export const SOURCE_STORAGE_KEY = "tt-source";

/** A quote request counts toward a campaign when it comes within this many days of the click. */
export const SOURCE_DAYS = 30;

/** The utm_campaign value for a campaign or template name: "1. Intro with products (day 1)" -> "1-intro-with-products-day-1". */
export function campaignTag(name: string): string {
  return truncateSlug(slugify(name), 80) || "campaign";
}

const SKIPPED_PATHS = /^\/(?:unsubscribe|api\/)/;

/**
 * Adds utm_source=email, utm_medium=email and utm_campaign=<tag> to every link to our own site
 * (with or without "www."). Unsubscribe links, links that already carry UTM tags and links to other
 * sites are left as they are.
 */
export function addUtmTags(html: string, siteUrl: string, tag: string): string {
  let host: string;
  try {
    host = new URL(siteUrl).hostname.replace(/^www\./, "");
  } catch {
    return html;
  }
  const escapedHost = host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const link = new RegExp(`(href=)(["'])(https?://(?:www\\.)?${escapedHost})(/[^"'#]*)?(#[^"']*)?\\2`, "gi");
  const params = `utm_source=email&amp;utm_medium=email&amp;utm_campaign=${encodeURIComponent(tag)}`;

  return html.replace(link, (whole, attr: string, quote: string, origin: string, path = "", hash = "") => {
    const pathname = path.split("?")[0] || "/";
    if (SKIPPED_PATHS.test(pathname) || /[?&](?:amp;)?utm_/i.test(path)) return whole;
    const base = path || "/";
    const joiner = base.includes("?") ? (base.endsWith("?") ? "" : "&amp;") : "?";
    return `${attr}${quote}${origin}${base}${joiner}${params}${hash}${quote}`;
  });
}

/** A source read from a page address, such as "email / 1-intro-with-products-day-1", or null when it has no UTM tags. */
export function sourceFromSearch(search: string): string | null {
  const query = new URLSearchParams(search);
  const campaign = query.get("utm_campaign")?.trim() ?? "";
  const medium = (query.get("utm_medium") || query.get("utm_source") || "").trim();
  if (!campaign && !medium) return null;
  return cleanSource([medium, campaign].filter(Boolean).join(" / ")) || null;
}

/** Keeps a source to letters, digits and a few separators, at most SOURCE_MAX characters. */
export function cleanSource(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9 ./_:-]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, SOURCE_MAX)
    .trim();
}

type Stored = { source: string; at: number };

/** Remembers the source of this visit (the latest campaign click wins). Storage can be blocked, so errors are ignored. */
export function rememberSource(search: string, now = Date.now()): void {
  const source = sourceFromSearch(search);
  if (!source) return;
  try {
    window.localStorage.setItem(SOURCE_STORAGE_KEY, JSON.stringify({ source, at: now } satisfies Stored));
  } catch {
    // Private mode or blocked storage: the visit is still counted by Google Analytics.
  }
}

/** The remembered source, or "" when there is none or it is older than SOURCE_DAYS. */
export function rememberedSource(now = Date.now()): string {
  try {
    const raw = window.localStorage.getItem(SOURCE_STORAGE_KEY);
    if (!raw) return "";
    const stored = JSON.parse(raw) as Partial<Stored>;
    if (typeof stored.source !== "string" || typeof stored.at !== "number") return "";
    if (now - stored.at > SOURCE_DAYS * 24 * 60 * 60 * 1000) return "";
    return cleanSource(stored.source);
  } catch {
    return "";
  }
}
