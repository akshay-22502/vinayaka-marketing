import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DOCUMENTS_BUCKET } from "@/lib/admin/documents";
import { quotationFileName } from "@/lib/admin/quotations";
import { loadQuotationPdfData } from "@/lib/quotation-pdf/load";
import { renderQuotationPdf } from "@/lib/quotation-pdf/render";
import { MAX_EMAIL_ATTACHMENT_BYTES, tooBigMessage, type EmailAttachmentRef } from "./attachments";

/** An attachment ready to go into an email. */
export type EmailAttachment = { filename: string; content: Buffer; contentType: string };

export type LoadedAttachments = { ok: true; files: EmailAttachment[] } | { ok: false; error: string };

const TYPES_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  csv: "text/csv",
};

function typeOf(name: string, given: string | undefined): string {
  if (given && given !== "application/octet-stream") return given;
  const extension = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  return TYPES_BY_EXTENSION[extension] ?? "application/octet-stream";
}

/** Keeps the stored file's extension on the name the person chose, if they removed it. */
function withExtension(name: string, path: string): string {
  const extension = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  if (!extension || extension.includes("/") || name.toLowerCase().endsWith(`.${extension}`)) return name;
  return `${name}.${extension}`;
}

/**
 * Fetches the uploaded files (with the admin's own session, so the bucket's admin-only policy
 * applies) and makes each quotation's PDF. Refuses the lot when one is missing or they are too big
 * together, so an email never goes out without something the admin meant to send.
 */
export async function loadAttachments(supabase: SupabaseClient, refs: readonly EmailAttachmentRef[]): Promise<LoadedAttachments> {
  const files: EmailAttachment[] = [];
  let total = 0;
  for (const ref of refs) {
    if (ref.kind === "upload") {
      const { data, error } = await supabase.storage.from(DOCUMENTS_BUCKET).download(ref.path);
      if (error || !data) {
        console.error("Could not fetch an email attachment", ref.path, error);
        return { ok: false, error: `"${ref.name}" could not be fetched, so nothing was sent. Remove it and attach it again.` };
      }
      const content = Buffer.from(await data.arrayBuffer());
      const filename = withExtension(ref.name, ref.path);
      files.push({ filename, content, contentType: typeOf(filename, data.type) });
      total += content.length;
    } else {
      const pdfData = await loadQuotationPdfData(supabase, ref.id);
      if (!pdfData) return { ok: false, error: "That quotation no longer exists, so nothing was sent. Remove it and choose again." };
      let content: Buffer;
      try {
        content = await renderQuotationPdf(pdfData);
      } catch (error) {
        console.error("Could not make the quotation PDF for an email", error);
        return { ok: false, error: `The PDF of ${pdfData.quote.quote_number} could not be made, so nothing was sent. Please try again.` };
      }
      files.push({ filename: quotationFileName(pdfData.quote), content, contentType: "application/pdf" });
      total += content.length;
    }
    if (total > MAX_EMAIL_ATTACHMENT_BYTES) return { ok: false, error: tooBigMessage() };
  }
  return { ok: true, files };
}

/** Deletes the uploaded files once their email has gone (the copy in Sent keeps them). Only logs a failure. */
export async function removeUploads(supabase: SupabaseClient, refs: readonly EmailAttachmentRef[]): Promise<void> {
  const paths = refs.flatMap((ref) => (ref.kind === "upload" ? [ref.path] : []));
  if (!paths.length) return;
  const { error } = await supabase.storage.from(DOCUMENTS_BUCKET).remove(paths);
  if (error) console.error("Could not tidy up sent email attachments", error);
}
