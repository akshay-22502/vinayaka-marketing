// Plain helpers for the admin inbox (no network, no "server-only"), so they can be unit tested:
// which folders the inbox shows, matching an address to a buyer or supplier, and building a reply.

/** The folders Admin > Inbox shows, by the key used in its URLs. */
export const INBOX_FOLDERS = ["inbox", "sent", "spam"] as const;
export type InboxFolder = (typeof INBOX_FOLDERS)[number];

export const FOLDER_LABELS: Record<InboxFolder, string> = {
  inbox: "Inbox",
  sent: "Sent",
  spam: "Spam",
};

/** A folder key from a URL value, or "inbox" for anything else. */
export function parseFolder(value: unknown): InboxFolder {
  return typeof value === "string" && (INBOX_FOLDERS as readonly string[]).includes(value) ? (value as InboxFolder) : "inbox";
}

/** A message number from a URL value (a positive whole number), or null. */
export function parseUid(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{1,10}$/.test(value)) return null;
  const uid = Number(value);
  return uid > 0 ? uid : null;
}

/** A 1-based page number from a URL value. */
export function parsePage(value: unknown): number {
  const page = typeof value === "string" && /^\d{1,5}$/.test(value) ? Number(value) : 1;
  return page > 0 ? page : 1;
}

/** Messages shown on one page of a folder. */
export const PAGE_SIZE = 25;

/**
 * Which message sequence numbers (1 = oldest) hold page `page` of a folder of `total` messages,
 * newest first. Null when the page is past the end.
 */
export function pageRange(total: number, page: number, size = PAGE_SIZE): { from: number; to: number } | null {
  const to = total - (page - 1) * size;
  if (to < 1) return null;
  return { from: Math.max(1, to - size + 1), to };
}

const ADDRESS_PATTERN = /[^@\s,;<>"'()[\]:]+@[^@\s,;<>"'()[\]:]+\.[a-z]{2,}/gi;

/** Every email address in a free-text field ("a@x.com, Sales <b@y.com>"), lower case, without repeats. */
export function extractAddresses(field: string | null | undefined): string[] {
  if (!field) return [];
  const found = field.match(ADDRESS_PATTERN) ?? [];
  return [...new Set(found.map((address) => address.replace(/^mailto:/i, "").replace(/\.$/, "").toLowerCase()))];
}

/** The part after the @, lower case. */
export function domainOf(address: string): string {
  return address.slice(address.lastIndexOf("@") + 1).toLowerCase();
}

/**
 * Mail providers anyone can sign up to: two people on gmail.com are not the same company, so these
 * domains never link a message to a buyer or supplier by domain alone.
 */
const PUBLIC_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.in", "yahoo.in", "ymail.com", "rediffmail.com", "rediff.com",
  "hotmail.com", "outlook.com", "live.com", "msn.com", "icloud.com", "me.com", "mac.com", "aol.com", "protonmail.com",
  "proton.me", "zoho.com", "zohomail.in", "mail.com", "gmx.com", "yandex.com", "yandex.ru", "qq.com", "163.com",
  "126.com", "sina.com", "sohu.com", "aliyun.com", "foxmail.com", "naver.com", "hotmail.co.uk", "outlook.in",
  "emirates.net.ae", "eim.ae",
]);

export function isPublicDomain(domain: string): boolean {
  return PUBLIC_DOMAINS.has(domain.toLowerCase());
}

export type ContactKind = "buyer" | "supplier";

/** A buyer or supplier an email address belongs to. */
export type LinkedContact = {
  kind: ContactKind;
  id: string;
  name: string;
  /** Buyers only: their onboarding status. */
  status?: string;
  /** "address": the exact address is on their record; "domain": only the company's domain matches. */
  match: "address" | "domain";
};

export type ContactRecord = { kind: ContactKind; id: string; name: string; email: string; status?: string };

export type ContactIndex = {
  byAddress: Map<string, LinkedContact[]>;
  byDomain: Map<string, LinkedContact[]>;
};

function push(map: Map<string, LinkedContact[]>, key: string, contact: LinkedContact) {
  const list = map.get(key) ?? [];
  if (!list.some((entry) => entry.kind === contact.kind && entry.id === contact.id)) list.push(contact);
  map.set(key, list);
}

/** Indexes buyers and suppliers by every address on their record and by their company domains. */
export function buildContactIndex(records: ContactRecord[]): ContactIndex {
  const index: ContactIndex = { byAddress: new Map(), byDomain: new Map() };
  for (const record of records) {
    const base = { kind: record.kind, id: record.id, name: record.name, ...(record.status ? { status: record.status } : {}) };
    for (const address of extractAddresses(record.email)) {
      push(index.byAddress, address, { ...base, match: "address" });
      const domain = domainOf(address);
      if (!isPublicDomain(domain)) push(index.byDomain, domain, { ...base, match: "domain" });
    }
  }
  return index;
}

/**
 * The buyers and suppliers an address belongs to: those with that exact address, or else those
 * whose company domain it is (a colleague writing from the same company). Empty when none.
 */
export function matchContacts(address: string | null | undefined, index: ContactIndex): LinkedContact[] {
  if (!address) return [];
  const lower = address.toLowerCase();
  const exact = index.byAddress.get(lower);
  if (exact?.length) return exact;
  const domain = domainOf(lower);
  if (isPublicDomain(domain)) return [];
  return index.byDomain.get(domain) ?? [];
}

/** "Re: <subject>", without stacking "Re: Re:". */
export function replySubject(subject: string | null | undefined): string {
  const clean = (subject ?? "").trim();
  if (!clean) return "Re: (no subject)";
  return /^re\s*:/i.test(clean) ? clean : `Re: ${clean}`;
}

/** The References header of a reply: the original's references, then its own id (RFC 5322 3.6.4). */
export function replyReferences(messageId: string | null | undefined, references: string | string[] | null | undefined): string | undefined {
  const list = (Array.isArray(references) ? references : (references ?? "").split(/\s+/)).map((entry) => entry.trim()).filter(Boolean);
  if (messageId && !list.includes(messageId)) list.push(messageId);
  // Long threads: the first id and the last few are enough for every mail program to thread it.
  const trimmed = list.length > 12 ? [list[0], ...list.slice(-11)] : list;
  return trimmed.length ? trimmed.join(" ") : undefined;
}

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** The "On <date>, <who> wrote:" line above a quoted message. */
export function quoteHeader(fromLabel: string, date: Date | null | undefined): string {
  const when = date
    ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(date)
    : null;
  return when ? `On ${when}, ${fromLabel} wrote:` : `${fromLabel} wrote:`;
}

/** Text of a reply: what was typed, then the original quoted with "> ". */
export function buildReplyText(body: string, header: string, originalText: string): string {
  const quoted = originalText
    .replace(/\r\n/g, "\n")
    .trimEnd()
    .split("\n")
    .map((line) => (line ? `> ${line}` : ">"))
    .join("\n");
  return `${body.trimEnd()}\n\n${header}\n${quoted}\n`;
}

/** HTML of a reply: what was typed (line breaks kept), then the original in a quote block. */
export function buildReplyHtml(body: string, header: string, originalText: string): string {
  const paragraphs = escapeHtml(body.trimEnd()).replace(/\r\n/g, "\n").replace(/\n/g, "<br>");
  const quoted = escapeHtml(originalText.trimEnd()).replace(/\r\n/g, "\n").replace(/\n/g, "<br>");
  return [
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#0f172a">',
    `<div>${paragraphs}</div>`,
    `<p style="margin:24px 0 8px;color:#475569;font-size:13px">${escapeHtml(header)}</p>`,
    `<blockquote style="margin:0;padding-left:12px;border-left:3px solid #cbd5e1;color:#475569;font-size:13px">${quoted}</blockquote>`,
    "</div>",
  ].join("");
}

/** HTML of an email written in a plain text box: line breaks kept, nothing quoted. */
export function messageHtml(body: string): string {
  const paragraphs = escapeHtml(body.trimEnd()).replace(/\r\n/g, "\n").replace(/\n/g, "<br>");
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#0f172a">${paragraphs}</div>`;
}

/**
 * The HTML of a received email, ready for a sandboxed frame: links open in a new tab (the frame
 * itself cannot navigate) and the page has a readable default font. Scripts never run, because the
 * frame's sandbox does not allow them. Unless `remoteImages`, pictures from other sites are blocked
 * (a Content-Security-Policy in the page), so senders' tracking pixels cannot tell them it was read.
 */
export function framedEmailHtml(html: string, remoteImages = false): string {
  const policy = remoteImages ? "" : `<meta http-equiv="Content-Security-Policy" content="img-src data: cid:; media-src data:">`;
  const head = `<meta charset="utf-8">${policy}<base target="_blank"><style>body{margin:12px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#0f172a;overflow-wrap:anywhere}img{max-width:100%;height:auto}${remoteImages ? "" : "img[src^=http]{display:none}"}</style>`;
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (tag) => `${tag}${head}`);
  return `<!doctype html><html><head>${head}</head><body>${html}</body></html>`;
}

/** Whether an email's HTML loads pictures from other sites. */
export function hasRemoteImages(html: string): boolean {
  return /<img[^>]+src\s*=\s*["']?https?:/i.test(html) || /url\(\s*["']?https?:/i.test(html);
}

/** A plain-text email shown in the same frame. */
export function textAsHtml(text: string): string {
  return `<div style="white-space:pre-wrap">${escapeHtml(text)}</div>`;
}

/** A short "12 KB" / "1.4 MB" size. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
