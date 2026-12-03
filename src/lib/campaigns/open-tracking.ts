// Open and click tracking for campaign emails. Each email gets a private token: a 1x1 image at
// /api/email/open/<token> counts an open when the inbox loads images, and links to our own site
// go through /api/email/click/<token>?u=<page> first, which counts a click and redirects.
//
// Opens are approximate: Apple Mail loads every image when the email arrives, and some inboxes
// block images. Clicks are a firmer signal.
//
// Plain module (no server or browser APIs), so the send action, the routes and unit tests share it.

const TOKEN_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether a string looks like a tracking token (a UUID). */
export function isTrackingToken(value: string | null | undefined): value is string {
  return typeof value === "string" && TOKEN_PATTERN.test(value);
}

function origin(siteUrl: string): string {
  return siteUrl.replace(/\/+$/, "");
}

/** The address of the invisible open image for one email. */
export function openPixelUrl(siteUrl: string, token: string): string {
  return `${origin(siteUrl)}/api/email/open/${token}`;
}

/** The tracked address for a link in one email. */
export function clickUrl(siteUrl: string, token: string, target: string): string {
  return `${origin(siteUrl)}/api/email/click/${token}?u=${encodeURIComponent(target)}`;
}

/** Adds the invisible open image at the end of the email body (or the end of the HTML). */
export function addOpenPixel(html: string, pixelUrl: string): string {
  const img = `<img src="${pixelUrl}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0;margin:0;padding:0;" />`;
  const close = html.toLowerCase().lastIndexOf("</body>");
  if (close === -1) return html + img;
  return html.slice(0, close) + img + html.slice(close);
}

function siteHost(siteUrl: string): string | null {
  try {
    return new URL(siteUrl).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}

/** Links that must keep working without a stop on the way: unsubscribing, and our own API. */
const UNTRACKED_PATHS = /^\/(?:unsubscribe|api\/)/;

/**
 * Sends every link to our own site (with or without "www.") through the click counter. Unsubscribe
 * and API links, and links to other sites, phone numbers and email addresses are left as they are.
 */
export function trackClicks(html: string, siteUrl: string, token: string): string {
  const host = siteHost(siteUrl);
  if (!host) return html;
  const escapedHost = host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const link = new RegExp(`(<a\\b[^>]*?\\bhref=)(["'])(https?://(?:www\\.)?${escapedHost}(?::\\d+)?(?:[/?#][^"']*)?)\\2`, "gi");
  return html.replace(link, (whole, attr: string, quote: string, href: string) => {
    const target = href.replace(/&amp;/g, "&");
    let path: string;
    try {
      path = new URL(target).pathname;
    } catch {
      return whole;
    }
    if (UNTRACKED_PATHS.test(path)) return whole;
    return `${attr}${quote}${clickUrl(siteUrl, token, target)}${quote}`;
  });
}

/**
 * Where a tracked link may send someone: only to a page of our own site, so the counter can never
 * be used to redirect to another site. Anything else goes to the home page.
 */
export function safeRedirectTarget(raw: string | null, siteUrl: string): string {
  const home = `${origin(siteUrl)}/`;
  const host = siteHost(siteUrl);
  if (!raw || !host) return home;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return home;
    if (url.username || url.password) return home;
    if (url.hostname.replace(/^www\./, "").toLowerCase() !== host) return home;
    return url.toString();
  } catch {
    return home;
  }
}

/** The 1x1 transparent GIF returned by the open image. */
export const TRANSPARENT_GIF = Uint8Array.from(atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"), (c) => c.charCodeAt(0));

// Counting ---------------------------------------------------------------------------------------

export type TrackedRow = { tracked: boolean; opened_at: string | null; clicked_at: string | null };

export type EmailStats = {
  /** Emails sent (tracked or not). */
  sent: number;
  /** Emails sent with the open image and tracked links. */
  tracked: number;
  opened: number;
  clicked: number;
  /** Opened out of tracked, 0 to 1, or null when nothing tracked was sent. */
  openRate: number | null;
  clickRate: number | null;
};

/** Counts sent rows: how many were tracked, opened and clicked, and the rates over tracked emails. */
export function emailStats(rows: readonly TrackedRow[]): EmailStats {
  let tracked = 0;
  let opened = 0;
  let clicked = 0;
  for (const row of rows) {
    if (!row.tracked) continue;
    tracked += 1;
    if (row.opened_at) opened += 1;
    if (row.clicked_at) clicked += 1;
  }
  return {
    sent: rows.length,
    tracked,
    opened,
    clicked,
    openRate: tracked > 0 ? opened / tracked : null,
    clickRate: tracked > 0 ? clicked / tracked : null,
  };
}

/** A rate as a whole percentage, such as "42%", or "–" when there is nothing to measure. */
export function formatRate(rate: number | null): string {
  return rate === null ? "–" : `${Math.round(rate * 100)}%`;
}
