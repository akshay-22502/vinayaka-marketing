import { requireAdmin } from "@/lib/admin/require-admin";
import { mayOpenMessage } from "@/lib/email/inbox-access";
import { readAttachment } from "@/lib/email/imap";
import { INBOX_FOLDERS, parseUid, type InboxFolder } from "@/lib/email/inbox";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

type Context = { params: Promise<{ folder: string; uid: string; index: string }> };

/** Types a browser may show inline; anything else is downloaded, so no sent HTML or SVG ever runs on our site. */
const SAFE_INLINE = new Set(["application/pdf", "image/png", "image/jpeg", "image/gif", "image/webp", "text/plain"]);

/** Downloads one attachment of an inbox email (admins only). */
export async function GET(_request: Request, { params }: Context) {
  const { supabase, access } = await requireAdmin("inbox", "view");
  const { folder, uid: uidParam, index: indexParam } = await params;
  const uid = parseUid(uidParam);
  const index = /^\d{1,3}$/.test(indexParam) ? Number(indexParam) : -1;
  if (!(INBOX_FOLDERS as readonly string[]).includes(folder) || !uid || index < 0) return new Response("Not found", { status: 404 });

  let attachment;
  try {
    if (!(await mayOpenMessage(access, supabase, folder as InboxFolder, uid))) return new Response("Not found", { status: 404 });
    attachment = await readAttachment(folder as InboxFolder, uid, index);
  } catch (error) {
    console.error("Could not read the attachment", error);
    return new Response("Could not open the mailbox right now. Please try again.", { status: 502 });
  }
  if (!attachment) return new Response("Not found", { status: 404 });

  const type = attachment.contentType.toLowerCase().split(";")[0].trim();
  const inline = SAFE_INLINE.has(type);
  const asciiName = attachment.filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return new Response(new Uint8Array(attachment.content), {
    headers: {
      "Content-Type": inline ? type : "application/octet-stream",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(attachment.filename)}`,
      "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
