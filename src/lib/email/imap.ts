import "server-only";
import { ImapFlow, type FetchMessageObject, type MessageAddressObject } from "imapflow";
import { simpleParser, type AddressObject, type ParsedMail } from "mailparser";
import { smtpConfig } from "@/lib/email/smtp";
import { looksLikeBounce, parseBounce, type BounceMessageInfo } from "@/lib/email/bounces";
import { pageRange, type InboxFolder } from "@/lib/email/inbox";

// Reading the info@ mailbox over IMAP, live, for Admin > Inbox. Nothing is copied into the
// database: each page opens the mailbox, reads what it shows and closes it again. It signs in with
// the same mailbox and password as sending (SMTP_USER / SMTP_PASSWORD), so there is no new secret.

export const IMAP_DEFAULTS = { host: "imap.hostinger.com", port: 993 } as const;

/** Shown when SMTP_PASSWORD is not set, so the mailbox cannot be opened. */
export const INBOX_NOT_CONFIGURED_MESSAGE =
  "The inbox is off because the mailbox password is not set. Add SMTP_PASSWORD on Vercel (the same one used for sending) and redeploy.";

/** Shown when the mail server cannot be reached or refuses the sign-in. */
export const INBOX_UNREACHABLE_MESSAGE =
  "Could not open the mailbox right now. Hostinger may be busy, or the mailbox password changed. Try again in a minute.";

/** Messages larger than this are not opened in the admin (open them in Hostinger webmail). */
export const MAX_MESSAGE_BYTES = 25 * 1024 * 1024;

export type ImapConfig = { host: string; port: number; user: string; password: string };

/** IMAP settings: IMAP_HOST / IMAP_PORT when set, else Hostinger's, with the SMTP mailbox and password. */
export function imapConfig(): ImapConfig | null {
  const smtp = smtpConfig();
  if (!smtp) return null;
  const port = Number(process.env.IMAP_PORT?.trim() || IMAP_DEFAULTS.port);
  return {
    host: process.env.IMAP_HOST?.trim() || IMAP_DEFAULTS.host,
    port: Number.isInteger(port) && port > 0 ? port : IMAP_DEFAULTS.port,
    user: smtp.user,
    password: smtp.password,
  };
}

export function inboxReady(): boolean {
  return imapConfig() !== null;
}

/** Opens the mailbox, runs `work`, and always signs out again. */
export async function withMailbox<T>(work: (client: ImapFlow) => Promise<T>): Promise<T> {
  const config = imapConfig();
  if (!config) throw new Error(INBOX_NOT_CONFIGURED_MESSAGE);
  const client = new ImapFlow({
    host: config.host,
    port: config.port,
    secure: config.port === 993,
    auth: { user: config.user, pass: config.password },
    logger: false,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
  });
  // A dropped connection emits "error"; without a listener Node would crash the function.
  client.on("error", (error) => console.error("IMAP connection error", error));
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.logout().catch(() => client.close());
  }
}

const SPECIAL_USE: Record<Exclude<InboxFolder, "inbox">, string> = { sent: "\\Sent", spam: "\\Junk" };
const NAME_GUESS: Record<Exclude<InboxFolder, "inbox">, RegExp> = { sent: /^(inbox[./])?sent/i, spam: /^(inbox[./])?(spam|junk)/i };

/** The server's path of one of our folders (Hostinger: "INBOX", "INBOX.Sent", "INBOX.Spam" or similar). */
export async function folderPath(client: ImapFlow, folder: InboxFolder | "trash"): Promise<string | null> {
  if (folder === "inbox") return "INBOX";
  const boxes = await client.list();
  const use = folder === "trash" ? "\\Trash" : SPECIAL_USE[folder];
  const guess = folder === "trash" ? /^(inbox[./])?(trash|deleted)/i : NAME_GUESS[folder];
  return boxes.find((box) => box.specialUse === use)?.path ?? boxes.find((box) => guess.test(box.path))?.path ?? null;
}

export type Address = { name: string; address: string };

export type MessageSummary = {
  uid: number;
  subject: string;
  from: Address | null;
  to: Address[];
  date: string | null;
  seen: boolean;
  hasAttachments: boolean;
  /** Set when the summary came from a search over several folders. */
  folder?: InboxFolder;
};

function toAddress(entry: MessageAddressObject | undefined): Address | null {
  if (!entry?.address) return null;
  return { name: entry.name?.trim() ?? "", address: entry.address.toLowerCase() };
}

function hasAttachment(node: FetchMessageObject["bodyStructure"]): boolean {
  if (!node) return false;
  if (node.disposition === "attachment") return true;
  return (node.childNodes ?? []).some(hasAttachment);
}

function summarize(message: FetchMessageObject, folder?: InboxFolder): MessageSummary {
  const envelope = message.envelope;
  const date = envelope?.date ?? message.internalDate;
  return {
    uid: message.uid,
    subject: envelope?.subject?.trim() || "(no subject)",
    from: toAddress(envelope?.from?.[0]),
    to: (envelope?.to ?? []).map(toAddress).filter((entry): entry is Address => entry !== null),
    date: date ? new Date(date).toISOString() : null,
    seen: message.flags?.has("\\Seen") ?? false,
    hasAttachments: hasAttachment(message.bodyStructure),
    ...(folder ? { folder } : {}),
  };
}

const SUMMARY_QUERY = { uid: true, envelope: true, flags: true, internalDate: true, bodyStructure: true } as const;

function newestFirst(a: MessageSummary, b: MessageSummary): number {
  return (b.date ?? "").localeCompare(a.date ?? "") || b.uid - a.uid;
}

export type FolderPage = { messages: MessageSummary[]; total: number; unseen: number; missing?: boolean };

/**
 * One page of a folder, newest first. With `search`, the messages whose sender, recipient or
 * subject contain it (the whole result, newest first, at most 100).
 */
export async function listFolder(folder: InboxFolder, page: number, search?: string): Promise<FolderPage> {
  return withMailbox(async (client) => {
    const path = await folderPath(client, folder);
    if (!path) return { messages: [], total: 0, unseen: 0, missing: true };
    const lock = await client.getMailboxLock(path, { readOnly: true });
    try {
      const mailbox = client.mailbox;
      const total = mailbox ? mailbox.exists : 0;
      const unseenUids = total ? await client.search({ seen: false }, { uid: true }) : [];
      const unseen = Array.isArray(unseenUids) ? unseenUids.length : 0;
      if (!total) return { messages: [], total: 0, unseen };

      if (search) {
        const found = await client.search({ or: [{ from: search }, { to: search }, { subject: search }] }, { uid: true });
        const uids = (Array.isArray(found) ? found : []).sort((a, b) => b - a).slice(0, 100);
        if (!uids.length) return { messages: [], total: 0, unseen };
        const messages = (await client.fetchAll(uids, SUMMARY_QUERY, { uid: true })).map((entry) => summarize(entry));
        return { messages: messages.sort(newestFirst), total: uids.length, unseen };
      }

      const range = pageRange(total, page);
      if (!range) return { messages: [], total, unseen };
      const messages = (await client.fetchAll(`${range.from}:${range.to}`, SUMMARY_QUERY)).map((entry) => summarize(entry));
      return { messages: messages.sort(newestFirst), total, unseen };
    } finally {
      lock.release();
    }
  });
}

export type AttachmentInfo = { index: number; filename: string; contentType: string; size: number };

export type FullMessage = MessageSummary & {
  cc: Address[];
  replyTo: Address | null;
  messageId: string | null;
  references: string[];
  html: string | null;
  text: string;
  attachments: AttachmentInfo[];
  tooLarge?: boolean;
};

function addresses(value: AddressObject | AddressObject[] | undefined): Address[] {
  const list = Array.isArray(value) ? value : value ? [value] : [];
  return list
    .flatMap((group) => group.value)
    .filter((entry) => entry.address)
    .map((entry) => ({ name: entry.name?.trim() ?? "", address: (entry.address ?? "").toLowerCase() }));
}

function referencesOf(parsed: ParsedMail): string[] {
  const value = parsed.references;
  return Array.isArray(value) ? value : value ? value.split(/\s+/).filter(Boolean) : [];
}

/** Downloads and parses one message (null when it no longer exists). */
async function fetchParsed(client: ImapFlow, uid: number): Promise<{ summary: MessageSummary; size: number; parsed: ParsedMail | null } | null> {
  const head = await client.fetchOne(String(uid), { ...SUMMARY_QUERY, size: true }, { uid: true });
  if (!head) return null;
  const summary = summarize(head);
  const size = head.size ?? 0;
  if (size > MAX_MESSAGE_BYTES) return { summary, size, parsed: null };
  const full = await client.fetchOne(String(uid), { uid: true, source: true }, { uid: true });
  if (!full || !full.source) return null;
  return { summary, size, parsed: await simpleParser(full.source) };
}

/**
 * One whole message. Opening it marks it read in the mailbox (as webmail does), unless
 * `markSeen` is false.
 */
export async function readMessage(folder: InboxFolder, uid: number, markSeen = true): Promise<FullMessage | null> {
  return withMailbox(async (client) => {
    const path = await folderPath(client, folder);
    if (!path) return null;
    const lock = await client.getMailboxLock(path);
    try {
      const result = await fetchParsed(client, uid);
      if (!result) return null;
      const { summary, parsed } = result;
      if (markSeen && !summary.seen) {
        await client.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true });
      }
      if (!parsed) {
        return { ...summary, cc: [], replyTo: null, messageId: null, references: [], html: null, text: "", attachments: [], tooLarge: true };
      }
      return {
        ...summary,
        cc: addresses(parsed.cc),
        replyTo: addresses(parsed.replyTo)[0] ?? null,
        messageId: parsed.messageId ?? null,
        references: referencesOf(parsed),
        html: typeof parsed.html === "string" ? parsed.html : null,
        text: parsed.text ?? "",
        attachments: parsed.attachments.flatMap((attachment, index) =>
          // Pictures shown inside the email itself (cid: links) are not listed as attachments.
          attachment.related && attachment.cid && attachment.contentDisposition === "inline"
            ? []
            : [
                {
                  index,
                  filename: attachment.filename || `attachment-${index + 1}`,
                  contentType: attachment.contentType || "application/octet-stream",
                  size: attachment.size ?? attachment.content.length,
                },
              ],
        ),
      };
    } finally {
      lock.release();
    }
  });
}

/** One attachment of a message, or null when the message or attachment is gone. */
export async function readAttachment(
  folder: InboxFolder,
  uid: number,
  index: number,
): Promise<{ filename: string; contentType: string; content: Buffer } | null> {
  return withMailbox(async (client) => {
    const path = await folderPath(client, folder);
    if (!path) return null;
    const lock = await client.getMailboxLock(path, { readOnly: true });
    try {
      const result = await fetchParsed(client, uid);
      const attachment = result?.parsed?.attachments[index];
      if (!attachment) return null;
      return {
        filename: attachment.filename || `attachment-${index + 1}`,
        contentType: attachment.contentType || "application/octet-stream",
        content: attachment.content,
      };
    } finally {
      lock.release();
    }
  });
}

/** Marks a message read or unread. */
export async function setSeen(folder: InboxFolder, uid: number, seen: boolean): Promise<void> {
  await withMailbox(async (client) => {
    const path = await folderPath(client, folder);
    if (!path) return;
    const lock = await client.getMailboxLock(path);
    try {
      if (seen) await client.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true });
      else await client.messageFlagsRemove(String(uid), ["\\Seen"], { uid: true });
    } finally {
      lock.release();
    }
  });
}

/** Moves a message to the mailbox's Trash folder (it can be restored from webmail). False when there is no Trash. */
export async function moveToTrash(folder: InboxFolder, uid: number): Promise<boolean> {
  return withMailbox(async (client) => {
    const [path, trash] = await Promise.all([folderPath(client, folder), folderPath(client, "trash")]);
    if (!path || !trash) return false;
    const lock = await client.getMailboxLock(path);
    try {
      return (await client.messageMove(String(uid), trash, { uid: true })) !== false;
    } finally {
      lock.release();
    }
  });
}

/** Saves a sent message (the raw email) in the Sent folder, read, so it shows in webmail too. */
export async function saveToSent(raw: Buffer): Promise<void> {
  await withMailbox(async (client) => {
    const path = await folderPath(client, "sent");
    if (path) await client.append(path, raw, ["\\Seen"]);
  });
}

/**
 * The latest messages from or to any of `addresses`, from Inbox and Sent together, newest first.
 * Used on a buyer's or supplier's page.
 */
export async function messagesWith(addresses: string[], limit = 20): Promise<MessageSummary[]> {
  const list = addresses.slice(0, 10);
  if (!list.length) return [];
  return withMailbox(async (client) => {
    const found: MessageSummary[] = [];
    for (const folder of ["inbox", "sent"] as const) {
      const path = await folderPath(client, folder);
      if (!path) continue;
      const lock = await client.getMailboxLock(path, { readOnly: true });
      try {
        const query = list.flatMap((address) => [{ from: address }, { to: address }, { cc: address }]);
        const uids = await client.search(query.length === 1 ? query[0] : { or: query }, { uid: true });
        const latest = (Array.isArray(uids) ? uids : []).sort((a, b) => b - a).slice(0, limit);
        if (!latest.length) continue;
        found.push(...(await client.fetchAll(latest, SUMMARY_QUERY, { uid: true })).map((entry) => summarize(entry, folder)));
      } finally {
        lock.release();
      }
    }
    return found.sort(newestFirst).slice(0, limit);
  });
}

/** How many emails in the Inbox are unread. */
export async function unreadCount(): Promise<number> {
  return withMailbox(async (client) => (await client.status("INBOX", { unseen: true })).unseen ?? 0);
}

/** Failure notices bigger than this are skipped (a real notice is a few kilobytes). */
const MAX_BOUNCE_BYTES = 5 * 1024 * 1024;

/**
 * Reads the failure notices ("bounces") in the Inbox from the last `days` days and returns the
 * addresses they say could not be reached. Looks at the newest `maxMessages` emails of that
 * period; `scanned` says how many that was.
 */
export async function scanBounces(days: number, maxMessages = 400): Promise<{ scanned: number; messages: BounceMessageInfo[] }> {
  return withMailbox(async (client) => {
    const own = [imapConfig()?.user ?? ""].filter(Boolean);
    const lock = await client.getMailboxLock("INBOX", { readOnly: true });
    try {
      const found = await client.search({ since: new Date(Date.now() - days * 24 * 60 * 60 * 1000) }, { uid: true });
      const uids = (Array.isArray(found) ? found : []).sort((a, b) => b - a).slice(0, maxMessages);
      if (!uids.length) return { scanned: 0, messages: [] };

      const heads = await client.fetchAll(uids, { uid: true, envelope: true, internalDate: true, size: true }, { uid: true });
      const candidates = heads
        .filter((head) => looksLikeBounce(head.envelope?.from?.[0]?.address, head.envelope?.subject) && (head.size ?? 0) <= MAX_BOUNCE_BYTES)
        .slice(0, 150);

      const messages: BounceMessageInfo[] = [];
      for (const head of candidates) {
        const full = await client.fetchOne(String(head.uid), { uid: true, source: true }, { uid: true });
        if (!full || !full.source) continue;
        const parsed = await simpleParser(full.source);
        const header = parsed.headers.get("x-failed-recipients");
        const subject = head.envelope?.subject?.trim() || "(no subject)";
        const failures = parseBounce(
          {
            from: head.envelope?.from?.[0]?.address ?? null,
            subject,
            text: parsed.text ?? "",
            report: parsed.attachments
              .filter((attachment) => /delivery-status/i.test(attachment.contentType))
              .map((attachment) => attachment.content.toString("utf8"))
              .join("\n\n"),
            failedRecipients: typeof header === "string" ? header : undefined,
          },
          own,
        );
        if (failures.length) {
          const date = head.envelope?.date ?? head.internalDate;
          messages.push({ uid: head.uid, date: date ? new Date(date).toISOString() : null, subject, failures });
        }
      }
      return { scanned: uids.length, messages };
    } finally {
      lock.release();
    }
  });
}
