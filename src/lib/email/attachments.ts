import { UUID_PATTERN } from "@/lib/admin/schemas";

// Attachments on emails sent from the admin panel (Inbox replies, emails from a buyer's page).
// A file is uploaded from the browser straight to the private purchase-documents bucket under
// email-attachments/, so a big photo or PDF never passes through a Vercel request (4.5 MB cap);
// a quotation is made into its PDF on the server when the email is sent. Pure helpers here, so
// they are unit-tested; the loading is in attachments-server.ts.

/** Folder in the private documents bucket that holds files uploaded for emails. */
export const EMAIL_ATTACHMENTS_FOLDER = "email-attachments";

/** Most attachments on one email. */
export const MAX_EMAIL_ATTACHMENTS = 10;

/**
 * Largest total of all attachments on one email. Attachments grow by a third when they are put
 * into an email, and many mail servers (Gmail's included) refuse emails over 25 MB.
 */
export const MAX_EMAIL_ATTACHMENT_BYTES = 15 * 1024 * 1024;

export type EmailAttachmentRef =
  | { kind: "upload"; path: string; name: string; size: number }
  | { kind: "quotation"; id: string; name: string };

/** A quotation that can be attached, as offered in the picker. */
export type QuotationOption = { id: string; label: string };

const UPLOAD_PATH = new RegExp(
  `^${EMAIL_ATTACHMENTS_FOLDER}/[0-9]{4}-[0-9]{2}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[a-z0-9-]+(\\.[a-z0-9]{1,10})?$`,
  "i",
);

/** The folder a file uploaded now goes in: email-attachments/<yyyy-mm>. */
export function emailAttachmentFolder(now: Date = new Date()): string {
  return `${EMAIL_ATTACHMENTS_FOLDER}/${now.toISOString().slice(0, 7)}`;
}

/** Whether a storage path is one of our email uploads (never any other document in the bucket). */
export function isEmailUploadPath(path: string): boolean {
  return UPLOAD_PATH.test(path) && !path.includes("..");
}

/** The file name shown to the person who gets the email: no folder, slashes or control characters. */
export function cleanFileName(name: string, fallback = "attachment"): string {
  const base = name.slice(Math.max(name.lastIndexOf("/"), name.lastIndexOf("\\")) + 1);
  const cleaned = base.replace(/[\u0000-\u001f\u007f"<>|*?:]/g, "").trim().slice(0, 120);
  return cleaned || fallback;
}

export type ParsedAttachments = { ok: true; refs: EmailAttachmentRef[] } | { ok: false; error: string };

/**
 * Checks the attachments a page sent: our own upload paths and quotation ids only, at most
 * MAX_EMAIL_ATTACHMENTS, no repeats. Missing or empty means none.
 */
export function parseAttachments(value: unknown): ParsedAttachments {
  if (value === undefined || value === null) return { ok: true, refs: [] };
  if (!Array.isArray(value)) return { ok: false, error: "The attachments could not be read. Please choose them again." };
  if (value.length > MAX_EMAIL_ATTACHMENTS) return { ok: false, error: `Attach at most ${MAX_EMAIL_ATTACHMENTS} files.` };

  const refs: EmailAttachmentRef[] = [];
  const seen = new Set<string>();
  let total = 0;
  for (const entry of value) {
    if (!entry || typeof entry !== "object") return { ok: false, error: "The attachments could not be read. Please choose them again." };
    const item = entry as Record<string, unknown>;
    if (item.kind === "upload") {
      const path = typeof item.path === "string" ? item.path : "";
      const size = typeof item.size === "number" && Number.isFinite(item.size) && item.size > 0 ? item.size : 0;
      if (!isEmailUploadPath(path)) return { ok: false, error: "One attachment could not be found. Please remove it and attach it again." };
      if (seen.has(path)) continue;
      seen.add(path);
      total += size;
      refs.push({ kind: "upload", path, name: cleanFileName(typeof item.name === "string" ? item.name : ""), size });
    } else if (item.kind === "quotation") {
      const id = typeof item.id === "string" ? item.id : "";
      if (!UUID_PATTERN.test(id)) return { ok: false, error: "That quotation could not be found. Please choose it again." };
      if (seen.has(id)) continue;
      seen.add(id);
      refs.push({ kind: "quotation", id, name: cleanFileName(typeof item.name === "string" ? item.name : "", "Quotation") });
    } else {
      return { ok: false, error: "The attachments could not be read. Please choose them again." };
    }
  }
  if (total > MAX_EMAIL_ATTACHMENT_BYTES) return { ok: false, error: tooBigMessage() };
  return { ok: true, refs };
}

export function tooBigMessage(): string {
  return `The attachments add up to more than ${MAX_EMAIL_ATTACHMENT_BYTES / 1024 / 1024} MB, which many mail servers refuse. Remove one, or send it in a second email.`;
}

/** "Attached: a.pdf, b.jpg" for a buyer note, or "" for none. */
export function attachmentsNote(names: readonly string[]): string {
  return names.length ? ` Attached: ${names.join(", ")}.` : "";
}
