"use server";

import { revalidatePath } from "next/cache";
import { FORM_ERROR, NOT_FOUND_MESSAGE, failure, type ActionResult } from "@/lib/admin/action-result";
import { dbFailure } from "@/lib/admin/crud";
import { hitRateLimit, LIMITS, RATE_LIMITED_MESSAGE } from "@/lib/admin/rate-limit";
import { requireAdmin } from "@/lib/admin/require-admin";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AdminAccess } from "@/lib/admin/access";
import { mayOpenMessage } from "@/lib/email/inbox-access";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import { companyDomainKey } from "@/lib/email/bounces";
import { loadContactIndex } from "@/lib/email/contacts";
import { INBOX_NOT_CONFIGURED_MESSAGE, INBOX_UNREACHABLE_MESSAGE, inboxReady, moveToTrash, readMessage, setSeen } from "@/lib/email/imap";
import {
  buildReplyHtml,
  buildReplyText,
  domainOf,
  extractAddresses,
  isPublicDomain,
  matchContacts,
  parseFolder,
  quoteHeader,
  type InboxFolder,
  replyReferences,
  replySubject,
} from "@/lib/email/inbox";
import { attachmentsNote, parseAttachments } from "@/lib/email/attachments";
import { loadAttachments, removeUploads } from "@/lib/email/attachments-server";
import { sendFromMailbox } from "@/lib/email/reply";

// Admin > Inbox: replying, read/unread, delete, and "this buyer replied". The mailbox itself is
// the record (nothing is stored here), so every action reads the message again from the server
// rather than trusting what the page sent.

const MAX_REPLY_LENGTH = 20_000;
const GONE_MESSAGE = "This email is no longer in the mailbox. It may have been moved or deleted in webmail.";

function message(uid: unknown): number | null {
  return typeof uid === "number" && Number.isInteger(uid) && uid > 0 ? uid : null;
}

/** Whether this admin may act on the email (people limited to some countries: only their contacts' emails). */
async function allowedMessage(access: AdminAccess, supabase: SupabaseClient, folder: InboxFolder, uid: number): Promise<boolean> {
  try {
    return await mayOpenMessage(access, supabase, folder, uid);
  } catch (error) {
    console.error("Could not check the email", error);
    return false;
  }
}

function refresh(): void {
  revalidatePath("/admin/inbox", "layout");
}

/**
 * Sends a reply to an email, from info@, with the original quoted below and the thread headers
 * set, so it lands in the same conversation in the other person's mail program. A reply to one of
 * our own sent emails goes to the people it was sent to. Buyers the reply goes to get a note.
 */
export async function sendInboxReply(folderKey: unknown, uidValue: unknown, bodyValue: unknown, attachmentsValue?: unknown): Promise<ActionResult> {
  const { supabase, userId, access } = await requireAdmin("inbox", "edit");
  const folder = parseFolder(folderKey);
  const uid = message(uidValue);
  if (!uid) return failure({ [FORM_ERROR]: GONE_MESSAGE });
  const body = typeof bodyValue === "string" ? bodyValue.trim() : "";
  if (!body) return failure({ body: "Write your reply first." });
  if (body.length > MAX_REPLY_LENGTH) return failure({ body: `Keep the reply under ${MAX_REPLY_LENGTH.toLocaleString("en-IN")} characters.` });
  const parsed = parseAttachments(attachmentsValue);
  if (!parsed.ok) return failure({ attachments: parsed.error });
  if (!inboxReady()) return failure({ [FORM_ERROR]: INBOX_NOT_CONFIGURED_MESSAGE });
  if (!(await hitRateLimit(`inbox-reply:${userId}`, LIMITS.inboxRepliesPerUser))) return failure({ [FORM_ERROR]: RATE_LIMITED_MESSAGE });
  if (!(await allowedMessage(access, supabase, folder, uid))) return failure({ [FORM_ERROR]: GONE_MESSAGE });

  let original;
  try {
    original = await readMessage(folder, uid, false);
  } catch (error) {
    console.error("Could not read the email to reply to", error);
    return failure({ [FORM_ERROR]: INBOX_UNREACHABLE_MESSAGE });
  }
  if (!original) return failure({ [FORM_ERROR]: GONE_MESSAGE });

  const to = folder === "sent" ? original.to[0]?.address : (original.replyTo ?? original.from)?.address;
  if (!to) return failure({ [FORM_ERROR]: "This email has no address to reply to." });

  const fromLabel = original.from ? original.from.name || original.from.address : "They";
  const header = quoteHeader(fromLabel, original.date ? new Date(original.date) : null);
  const originalText = original.text || "";
  const loaded = await loadAttachments(supabase, parsed.refs);
  if (!loaded.ok) return failure({ attachments: loaded.error });
  try {
    await sendFromMailbox({
      to,
      subject: replySubject(original.subject),
      text: buildReplyText(body, header, originalText),
      html: buildReplyHtml(body, header, originalText),
      inReplyTo: original.messageId ?? undefined,
      references: replyReferences(original.messageId, original.references),
      attachments: loaded.files,
    });
  } catch (error) {
    console.error("Could not send the inbox reply", error);
    return failure({ [FORM_ERROR]: "The reply was not sent. The mail server refused it or could not be reached. Please try again." });
  }

  // A note on each buyer whose exact address the reply went to, so their page tells the story.
  try {
    const index = await loadContactIndex(supabase);
    const buyers = matchContacts(to, index).filter((contact) => contact.kind === "buyer" && contact.match === "address");
    if (buyers.length) {
      const noted = await supabase
        .from("wholesale_buyer_notes")
        .insert(
          buyers.map((buyer) => ({
            buyer_id: buyer.id,
            body: `Replied by email to ${to}: "${replySubject(original.subject)}".${attachmentsNote(loaded.files.map((file) => file.filename))}`,
          })),
        );
      if (noted.error) console.error("Could not add the reply note", noted.error);
      revalidatePath("/admin/buyers", "layout");
    }
  } catch (error) {
    console.error("Could not note the reply on the buyer", error);
  }

  await removeUploads(supabase, parsed.refs);
  refresh();
  return { ok: true };
}

/** Marks an email read or unread in the mailbox. */
export async function setInboxSeen(folderKey: unknown, uidValue: unknown, seen: unknown): Promise<ActionResult> {
  const { supabase, access } = await requireAdmin("inbox", "edit");
  const uid = message(uidValue);
  if (!uid) return failure({ [FORM_ERROR]: GONE_MESSAGE });
  if (!(await allowedMessage(access, supabase, parseFolder(folderKey), uid))) return failure({ [FORM_ERROR]: GONE_MESSAGE });
  try {
    await setSeen(parseFolder(folderKey), uid, seen === true);
  } catch (error) {
    console.error("Could not change the read flag", error);
    return failure({ [FORM_ERROR]: INBOX_UNREACHABLE_MESSAGE });
  }
  refresh();
  return { ok: true };
}

/** Moves an email to the mailbox's Trash (it can still be restored in webmail). */
export async function trashInboxMessage(folderKey: unknown, uidValue: unknown): Promise<ActionResult> {
  const { supabase, access } = await requireAdmin("inbox", "edit");
  const uid = message(uidValue);
  if (!uid) return failure({ [FORM_ERROR]: GONE_MESSAGE });
  if (!(await allowedMessage(access, supabase, parseFolder(folderKey), uid))) return failure({ [FORM_ERROR]: GONE_MESSAGE });
  try {
    if (!(await moveToTrash(parseFolder(folderKey), uid))) return failure({ [FORM_ERROR]: "The mailbox has no Trash folder, so nothing was deleted." });
  } catch (error) {
    console.error("Could not move the email to Trash", error);
    return failure({ [FORM_ERROR]: INBOX_UNREACHABLE_MESSAGE });
  }
  refresh();
  return { ok: true };
}

/**
 * "This buyer replied": a note that moves the buyer to In discussion, a Replied entry in their Email
 * log, and their newest campaign email marked replied, which takes them out of follow-up campaigns. Checks on the server that
 * the email really is from one of the buyer's addresses.
 */
export async function markBuyerReplied(buyerId: unknown, folderKey: unknown, uidValue: unknown): Promise<ActionResult> {
  const { supabase } = await requireAdmin("inbox", "edit");
  if (typeof buyerId !== "string" || !UUID_PATTERN.test(buyerId)) return failure({ [FORM_ERROR]: NOT_FOUND_MESSAGE });
  const uid = message(uidValue);
  if (!uid) return failure({ [FORM_ERROR]: GONE_MESSAGE });

  const buyer = await supabase.from("wholesale_buyers").select("id, email").eq("id", buyerId).maybeSingle();
  if (buyer.error) return dbFailure(buyer.error);
  if (!buyer.data) return failure({ [FORM_ERROR]: NOT_FOUND_MESSAGE });

  let original;
  try {
    original = await readMessage(parseFolder(folderKey), uid, false);
  } catch (error) {
    console.error("Could not read the email", error);
    return failure({ [FORM_ERROR]: INBOX_UNREACHABLE_MESSAGE });
  }
  if (!original) return failure({ [FORM_ERROR]: GONE_MESSAGE });

  const sender = original.from?.address ?? "";
  const theirs = extractAddresses(buyer.data.email as string);
  const senderDomain = domainOf(sender);
  const sameDomain = !isPublicDomain(senderDomain) && theirs.some((address) => domainOf(address) === senderDomain);
  if (!theirs.includes(sender) && !sameDomain) return failure({ [FORM_ERROR]: "This email is not from this buyer's address." });

  const noted = await supabase.from("wholesale_buyer_notes").insert({
    buyer_id: buyerId,
    body: `They replied by email from ${sender}: "${original.subject}".`,
    status: "in_discussion",
  });
  if (noted.error) return dbFailure(noted.error);

  // The reply also goes in the Email log, and marks their newest campaign email as replied, so
  // follow-up campaigns leave them out.
  const logged = await supabase.from("wholesale_buyer_logs").insert({
    buyer_id: buyerId,
    kind: "email",
    status: "replied",
    body: `From ${sender}: "${original.subject}".`.slice(0, 5000),
  });
  if (logged.error) console.error("Could not add the reply to the email log", logged.error);
  const latest = await supabase
    .from("email_campaign_recipients")
    .select("id")
    .eq("buyer_id", buyerId)
    .eq("status", "sent")
    .is("replied_at", null)
    .order("sent_at", { ascending: false })
    .limit(1);
  const latestId = (latest.data?.[0] as { id?: string } | undefined)?.id;
  if (latestId) {
    const marked = await supabase.from("email_campaign_recipients").update({ replied_at: new Date().toISOString() }).eq("id", latestId);
    if (marked.error) console.error("Could not mark the campaign email as replied", marked.error);
  }

  revalidatePath("/admin/buyers", "layout");
  refresh();
  return { ok: true };
}

const MAX_BOUNCE_ITEMS = 300;

/**
 * Marks buyers whose email address bounced: a "Bounced" entry in their Email log, which stops
 * campaigns from emailing them until a newer email entry replaces it. Each address is checked on
 * the server: it must be on the buyer's email field or on one of their people.
 */
export async function markBounced(itemsValue: unknown): Promise<ActionResult> {
  const { supabase } = await requireAdmin("inbox", "edit");
  if (!Array.isArray(itemsValue) || itemsValue.length === 0 || itemsValue.length > MAX_BOUNCE_ITEMS) {
    return failure({ [FORM_ERROR]: "Choose at least one bounced email to mark." });
  }
  const items: { buyerId: string; address: string; reason: string }[] = [];
  for (const entry of itemsValue as Record<string, unknown>[]) {
    const buyerId = entry?.buyerId;
    const address = entry?.address;
    const reason = entry?.reason;
    if (typeof buyerId !== "string" || !UUID_PATTERN.test(buyerId) || typeof address !== "string" || address.length > 320) {
      return failure({ [FORM_ERROR]: NOT_FOUND_MESSAGE });
    }
    items.push({ buyerId, address: address.trim().toLowerCase(), reason: typeof reason === "string" ? reason.replace(/\s+/g, " ").trim().slice(0, 300) : "" });
  }

  const ids = [...new Set(items.map((item) => item.buyerId))];
  const [buyers, people] = await Promise.all([
    supabase.from("wholesale_buyers").select("id, email").in("id", ids),
    supabase.from("people").select("buyer_id, email").in("buyer_id", ids),
  ]);
  if (buyers.error) return dbFailure(buyers.error);
  if (people.error) return dbFailure(people.error);

  const owned = new Map<string, Set<string>>();
  for (const row of buyers.data ?? []) owned.set(row.id as string, new Set(extractAddresses(row.email as string)));
  for (const row of people.data ?? []) {
    for (const address of extractAddresses(row.email as string)) owned.get(row.buyer_id as string)?.add(address);
  }
  for (const set of owned.values()) {
    for (const address of [...set]) {
      const domainKey = companyDomainKey(address);
      if (domainKey) set.add(domainKey);
    }
  }

  const seen = new Set<string>();
  const rows = items
    .filter((item) => {
      const key = `${item.buyerId}:${item.address}`;
      if (seen.has(key) || !(owned.get(item.buyerId)?.has(item.address) || owned.get(item.buyerId)?.has(companyDomainKey(item.address) ?? "-"))) return false;
      seen.add(key);
      return true;
    })
    .map((item) => ({
      buyer_id: item.buyerId,
      kind: "email" as const,
      status: "bounced" as const,
      body: `Bounced: ${item.address}.${item.reason ? ` ${item.reason}` : ""}`.slice(0, 5000),
    }));
  if (rows.length === 0) return failure({ [FORM_ERROR]: "None of these addresses is on that buyer any more, so nothing was marked." });

  const logged = await supabase.from("wholesale_buyer_logs").insert(rows);
  if (logged.error) return dbFailure(logged.error);

  revalidatePath("/admin/buyers", "layout");
  refresh();
  return { ok: true };
}
