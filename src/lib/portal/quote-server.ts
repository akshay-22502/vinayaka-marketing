import "server-only";
import { QUOTATION_ITEM_COLUMNS, type QuotationItemRow } from "@/lib/admin/quotations";
import { env } from "@/lib/env";
import { createMailer } from "@/lib/quote/mailer";
import { getServiceClient } from "@/lib/supabase/service";
import { PORTAL_QUOTE_COLUMNS, PORTAL_QUOTE_STATUSES, type PortalQuoteRow } from "./quotes";

// Quotations for the portal, read by the server for one company only (buyers have no access to
// sales_quotations themselves). Every function takes the company from the caller's portal session.

/** The company's visible quotations, newest first. */
export async function listPortalQuotes(buyerId: string): Promise<PortalQuoteRow[]> {
  const { data, error } = await getServiceClient()
    .from("sales_quotations")
    .select(PORTAL_QUOTE_COLUMNS)
    .eq("buyer_id", buyerId)
    .in("status", [...PORTAL_QUOTE_STATUSES])
    .order("quote_date", { ascending: false })
    .order("quote_number", { ascending: false })
    .limit(200);
  if (error) throw new Error(`Could not load quotations: ${error.message}`);
  return (data ?? []) as unknown as PortalQuoteRow[];
}

/** One visible quotation of the company with its lines, or null (also for another company's). */
export async function loadPortalQuote(buyerId: string, id: string): Promise<{ quote: PortalQuoteRow; items: QuotationItemRow[] } | null> {
  const service = getServiceClient();
  const found = await service
    .from("sales_quotations")
    .select(PORTAL_QUOTE_COLUMNS)
    .eq("id", id)
    .eq("buyer_id", buyerId)
    .in("status", [...PORTAL_QUOTE_STATUSES])
    .maybeSingle();
  if (found.error) throw new Error(`Could not load the quotation: ${found.error.message}`);
  if (!found.data) return null;
  const items = await service.from("sales_quotation_items").select(QUOTATION_ITEM_COLUMNS).eq("quotation_id", id).order("sort_order");
  if (items.error) throw new Error(`Could not load the quotation's products: ${items.error.message}`);
  return { quote: found.data as unknown as PortalQuoteRow, items: (items.data ?? []) as unknown as QuotationItemRow[] };
}

/** Where TerraTechBharat's own notices go: the quote recipient for the buyer's country, else info@. */
export async function teamAddress(country: string): Promise<string> {
  const { data } = await getServiceClient()
    .from("quote_recipients")
    .select("email")
    .eq("country", country === "AE" ? "AE" : "IN")
    .maybeSingle();
  return (data as { email?: string } | null)?.email?.trim() || "info@terratechbharat.com";
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Emails the team that a buyer answered a quotation. Errors are only logged. */
export async function notifyQuoteAnswer(input: {
  country: string;
  company: string;
  quoteNumber: string;
  quoteId: string;
  by: string;
  accepted: boolean;
  comment: string;
}): Promise<void> {
  const link = `${env.NEXT_PUBLIC_SITE_URL}/admin/quotations/${input.quoteId}`;
  const what = input.accepted ? "accepted" : "asked for changes to";
  try {
    await createMailer().send({
      to: await teamAddress(input.country),
      replyTo: input.by,
      subject: `${input.company} ${what} quotation ${input.quoteNumber}`,
      text: [
        `${input.by} at ${input.company} ${what} quotation ${input.quoteNumber} in the buyer portal.`,
        input.comment ? `\nTheir comment:\n${input.comment}` : "",
        `\nOpen it: ${link}`,
      ].join("\n"),
      html: `<div style="font-family:Arial,sans-serif;color:#1e293b;font-size:15px;line-height:1.5">
<p><strong>${escapeHtml(input.by)}</strong> at <strong>${escapeHtml(input.company)}</strong> ${what} quotation <strong>${escapeHtml(input.quoteNumber)}</strong> in the buyer portal.</p>
${input.comment ? `<p>Their comment:</p><blockquote style="margin:0 0 16px;padding:8px 12px;border-left:3px solid #D97A3A;white-space:pre-wrap">${escapeHtml(input.comment)}</blockquote>` : ""}
<p><a href="${escapeHtml(link)}">Open the quotation</a></p>
</div>`,
    });
  } catch (error) {
    console.error("Could not email the quotation answer", error);
  }
}

/** Emails a buyer's portal members that a quotation is waiting in the portal. Returns how many were emailed. */
export async function emailQuoteToMembers(buyerId: string, quote: { id: string; quote_number: string; company: string }): Promise<number> {
  const { data, error } = await getServiceClient().from("portal_members").select("email, name").eq("buyer_id", buyerId).neq("status", "removed");
  if (error) throw new Error(`Could not load the portal members: ${error.message}`);
  const link = `${env.NEXT_PUBLIC_SITE_URL}/portal/quotes/${quote.id}`;
  let sent = 0;
  for (const member of (data ?? []) as { email: string; name: string }[]) {
    const hello = member.name.trim() ? `Dear ${member.name.trim()},` : "Hello,";
    try {
      await createMailer().send({
        to: member.email,
        subject: `Quotation ${quote.quote_number} from TerraTechBharat`,
        text: [hello, "", `Our quotation ${quote.quote_number} for ${quote.company} is ready in your buyer portal.`, "You can download the PDF there, accept it or ask for changes.", "", link, "", "TerraTechBharat"].join("\n"),
        html: `<div style="font-family:Arial,sans-serif;color:#1e293b;font-size:15px;line-height:1.6;max-width:560px">
<p>${escapeHtml(hello)}</p>
<p>Our quotation <strong>${escapeHtml(quote.quote_number)}</strong> for ${escapeHtml(quote.company)} is ready in your buyer portal. You can download the PDF there, accept it or ask for changes.</p>
<p style="margin:24px 0"><a href="${escapeHtml(link)}" style="background:#D97A3A;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:6px;display:inline-block">Open the quotation</a></p>
<p>TerraTechBharat</p>
</div>`,
      });
      sent += 1;
    } catch (error) {
      console.error("Could not email the quotation to a portal member", error);
    }
  }
  return sent;
}
