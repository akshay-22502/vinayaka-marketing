import { extractAddresses } from "@/lib/email/inbox";

// Finding the emails that bounced. When a mail server cannot deliver an email it sends a failure
// notice (a "bounce") back to info@. These helpers read such notices and match the failed
// addresses to buyers, people and suppliers. Pure: the mailbox is read in imap.ts, the page and
// action are in the inbox folder, and the tests live in tests/unit/bounces.test.ts.

export type BounceFailure = {
  /** The address that could not be reached, lower case. */
  address: string;
  /** The mail server's reason, in one line. */
  reason: string;
  /** True for a permanent failure (the address does not exist), false for a temporary one (mailbox full). */
  permanent: boolean;
};

const BOUNCE_SENDERS = /^(mailer-daemon|mailerdaemon|postmaster|mail\.delivery\.subsystem|mail-daemon)$/i;
const BOUNCE_SUBJECT =
  /undeliver|delivery status notification|returned mail|mail delivery (failed|system|error)|delivery (has )?failed|delivery failure|failure notice|could not be delivered|couldn.t be delivered|not delivered|address not found|message not delivered/i;
// "Delivery Status Notification (Delay)" only says the server is still trying.
const DELAY_SUBJECT = /\bdelay(ed)?\b/i;

/** Whether a message with this sender and subject may be a failure notice. */
export function looksLikeBounce(from: string | null | undefined, subject: string | null | undefined): boolean {
  if (subject && DELAY_SUBJECT.test(subject) && !/fail|undeliver|not delivered/i.test(subject)) return false;
  const local = (from ?? "").split("@")[0]?.trim() ?? "";
  return BOUNCE_SENDERS.test(local) || BOUNCE_SUBJECT.test(subject ?? "");
}

export type BounceInput = {
  from: string | null;
  subject: string;
  /** The readable part of the notice. */
  text: string;
  /** The machine-readable part (message/delivery-status), when the notice has one. */
  report?: string;
  /** The X-Failed-Recipients header, when present. */
  failedRecipients?: string;
};

const ADDRESS = "[^\\s<>;,\"'()]+@[^\\s<>;,\"'()]+\\.[^\\s<>;,\"'()]+";

function oneLine(value: string, max = 240): string {
  const text = value.replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function cleanAddress(value: string): string {
  return value.replace(/^[<(]+|[>).:]+$/g, "").toLowerCase();
}

const TEMPORARY_WORDS = /mailbox (is )?full|over quota|quota exceeded|temporar|try again later|greylist/i;

function isPermanent(status: string | undefined, reason: string): boolean {
  if (status) return status.startsWith("5");
  if (TEMPORARY_WORDS.test(reason)) return false;
  if (/\b4\d\d\b/.test(reason) && !/\b5\d\d\b/.test(reason)) return false;
  return true;
}

/** The first server reply in the text ("550 5.1.1 ... User unknown"), or "". */
function serverReply(text: string): string {
  const match = text.match(/\b([45]\d\d[ -]\d\.\d+\.\d+[^\n]{0,200}|[45]\d\d [^\n]{4,200})/);
  return match ? oneLine(match[1] ?? "") : "";
}

/** Failures listed in the machine-readable part: one block per recipient. */
function fromReport(report: string): BounceFailure[] {
  const failures: BounceFailure[] = [];
  for (const block of report.split(/\r?\n\s*\r?\n/)) {
    const recipient = block.match(new RegExp(`(?:Final-Recipient|Original-Recipient):\\s*(?:rfc822\\s*;)?\\s*<?(${ADDRESS})>?`, "i"));
    if (!recipient) continue;
    const action = block.match(/^Action:\s*(\w+)/im)?.[1]?.toLowerCase();
    if (action && action !== "failed") continue;
    const status = block.match(/^Status:\s*(\d\.\d+\.\d+)/im)?.[1];
    const diagnostic = block.match(/^Diagnostic-Code:\s*(?:smtp\s*;)?\s*((?:.+)(?:\r?\n[ \t]+.+)*)/im)?.[1];
    const reason = oneLine(diagnostic ?? (status ? `Status ${status}` : "Delivery failed"));
    failures.push({ address: cleanAddress(recipient[1] ?? ""), reason, permanent: isPermanent(status, reason) });
  }
  return failures;
}

/** Failures named in the readable text, for servers that send no machine-readable part. */
function fromText(text: string, subject: string): BounceFailure[] {
  const found = new Set<string>();
  const patterns = [
    // Postfix: "<user@host>: host mx said: 550 ..."
    new RegExp(`<(${ADDRESS})>:\\s*(?:host|connect|Host)`, "g"),
    // Office 365: "Delivery has failed to these recipients or groups:\\n user@host"
    new RegExp(`(?:failed to these recipients or groups|following addresses? failed|could not be delivered to|wasn.t delivered to|not delivered to|delivery to the following recipients? failed(?: permanently)?)[:\\s]+<?(${ADDRESS})>?`, "gi"),
    // Exim: "user@host\\n   host mx [ip]: 550 ..."
    new RegExp(`^\\s*<?(${ADDRESS})>?\\s*$(?=\\s*\\n\\s*(?:host|SMTP error|retry timeout))`, "gim"),
    // "RCPT TO:<user@host>: 550 ..."
    new RegExp(`RCPT TO:\\s*<(${ADDRESS})>`, "gi"),
  ];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) found.add(cleanAddress(match[1] ?? ""));
  }
  const reply = serverReply(text) || oneLine(subject);
  return [...found].filter(Boolean).map((address) => ({ address, reason: reply, permanent: isPermanent(undefined, reply) }));
}

/**
 * The addresses a failure notice says it could not deliver to. Empty when the message is not a
 * failure notice, is only a delay warning, or names no address. `own` (our mailbox) is never a
 * failed recipient.
 */
export function parseBounce(input: BounceInput, own: string[] = []): BounceFailure[] {
  if (!looksLikeBounce(input.from, input.subject)) return [];
  let failures = input.report ? fromReport(input.report) : [];
  if (failures.length === 0 && input.failedRecipients) {
    const reply = serverReply(input.text) || oneLine(input.subject);
    failures = extractAddresses(input.failedRecipients).map((address) => ({ address, reason: reply, permanent: isPermanent(undefined, reply) }));
  }
  if (failures.length === 0) failures = fromText(input.text, input.subject);

  const ignored = new Set(own.map((address) => address.toLowerCase()));
  const seen = new Set<string>();
  return failures.filter((failure) => {
    if (!failure.address || ignored.has(failure.address) || /^(mailer-daemon|postmaster)@/.test(failure.address)) return false;
    if (seen.has(failure.address)) return false;
    seen.add(failure.address);
    return true;
  });
}

// ---- Matching the failed addresses to our records ---------------------------------------------

/** Who an address belongs to. */
export type BounceTarget = {
  kind: "buyer" | "supplier";
  id: string;
  company: string;
  /** "company": the company's own email field; "person": one of its people. */
  via: "company" | "person";
  person?: string;
  /** Buyers only: the latest entry in their Email log is already "Bounced". */
  alreadyBounced?: boolean;
};

export type BounceRecord = BounceTarget & { email: string };

const FREE_MAIL_DOMAINS = new Set(["gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.in", "yahoo.co.uk", "hotmail.com", "outlook.com", "live.com", "aol.com", "icloud.com", "rediffmail.com", "protonmail.com", "mail.com", "ymail.com"]);

/** "@example.com" for a company's own domain, or null for free mail providers. Used when a notice names a forwarded address. */
export function companyDomainKey(address: string): string | null {
  const domain = address.split("@")[1]?.trim().toLowerCase();
  return domain && !FREE_MAIL_DOMAINS.has(domain) ? `@${domain}` : null;
}

/** Every address on a record (company emails and people), mapped to who has it, plus "@domain" keys for company domains. */
export function buildBounceIndex(records: BounceRecord[]): Map<string, BounceTarget[]> {
  const index = new Map<string, BounceTarget[]>();
  for (const { email, ...target } of records) {
    for (const address of extractAddresses(email)) {
      const list = index.get(address) ?? [];
      if (!list.some((entry) => entry.kind === target.kind && entry.id === target.id && entry.via === target.via && entry.person === target.person)) {
        list.push(target);
      }
      index.set(address, list);
      const domainKey = companyDomainKey(address);
      if (domainKey) {
        const byDomain = index.get(domainKey) ?? [];
        if (!byDomain.some((entry) => entry.kind === target.kind && entry.id === target.id)) byDomain.push({ ...target, via: "company", person: undefined });
        index.set(domainKey, byDomain);
      }
    }
  }
  return index;
}

export type BounceMessageInfo = { uid: number; date: string | null; subject: string; failures: BounceFailure[] };

export type BounceRow = BounceFailure & {
  /** The newest notice about this address. */
  date: string | null;
  uid: number;
  targets: BounceTarget[];
};

/**
 * One row per failed address (the newest notice wins), newest first, with who it belongs to.
 * An address is skipped when `onlyKnown` is set and it is on no record.
 */
export function collectBounces(messages: BounceMessageInfo[], index: Map<string, BounceTarget[]>, onlyKnown = false): BounceRow[] {
  const rows = new Map<string, BounceRow>();
  for (const message of messages) {
    for (const failure of message.failures) {
      // A notice can name an address the mail was forwarded to (info@ -> someone@), so fall back to the company's domain.
      const domainKey = companyDomainKey(failure.address);
      const targets = index.get(failure.address) ?? (domainKey ? index.get(domainKey) : undefined) ?? [];
      if (onlyKnown && targets.length === 0) continue;
      const known = rows.get(failure.address);
      if (known && (known.date ?? "") >= (message.date ?? "")) continue;
      rows.set(failure.address, { ...failure, date: message.date, uid: message.uid, targets });
    }
  }
  return [...rows.values()].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.address.localeCompare(b.address));
}
