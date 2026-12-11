import "server-only";
import { env } from "@/lib/env";
import { createMailer } from "@/lib/quote/mailer";
import { getServiceClient } from "@/lib/supabase/service";
import { teamAddress } from "./quote-server";
import { PORTAL_REQUEST_COLUMNS, type PortalRequestRow } from "./requests";

// Quote requests sent from the portal, read and written by the server for one company only (buyers
// have no access to quote_requests themselves). Every function takes the company from the caller's
// portal session.

/** The company's portal requests, newest first. */
export async function listPortalRequests(buyerId: string, limit = 50): Promise<PortalRequestRow[]> {
  const { data, error } = await getServiceClient()
    .from("quote_requests")
    .select(PORTAL_REQUEST_COLUMNS)
    .eq("buyer_id", buyerId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not load quote requests: ${error.message}`);
  return (data ?? []) as PortalRequestRow[];
}

/** Published categories by slug, for showing and checking the products a buyer picked. */
export async function categoryNames(slugs?: string[]): Promise<Map<string, string>> {
  let query = getServiceClient().from("categories").select("slug, name").eq("published", true);
  if (slugs) {
    if (slugs.length === 0) return new Map();
    query = query.in("slug", slugs);
  }
  const { data, error } = await query;
  if (error) throw new Error(`Could not load categories: ${error.message}`);
  return new Map((data ?? []).map((row) => [row.slug as string, row.name as string]));
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Emails the team about a new portal request. Returns whether it was sent; errors are only logged. */
export async function notifyPortalRequest(input: {
  requestId: string;
  country: string;
  company: string;
  by: string;
  products: string[];
  quantity: string;
  delivery: string;
  message: string;
}): Promise<boolean> {
  const link = `${env.NEXT_PUBLIC_SITE_URL}/admin/quotes/${input.requestId}`;
  const rows: [string, string][] = (
    [
      ["Company", input.company],
      ["From", input.by],
      ["Products", input.products.join(", ")],
      ["Quantity", input.quantity],
      ["Deliver to", input.delivery],
    ] as [string, string][]
  ).filter(([, value]) => value);
  try {
    await createMailer().send({
      to: await teamAddress(input.country),
      replyTo: input.by,
      subject: `New quote request from ${input.company} (buyer portal)`,
      text: [
        `${input.by} at ${input.company} asked for a quote in the buyer portal.`,
        "",
        ...rows.map(([label, value]) => `${label}: ${value}`),
        input.message ? `\n${input.message}` : "",
        `\nOpen it: ${link}`,
      ].join("\n"),
      html: `<div style="font-family:Arial,sans-serif;color:#1e293b;font-size:15px;line-height:1.5">
<p><strong>${escapeHtml(input.by)}</strong> at <strong>${escapeHtml(input.company)}</strong> asked for a quote in the buyer portal.</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
${rows.map(([label, value]) => `<tr><th style="padding:4px 12px 4px 0;text-align:left;color:#475569;vertical-align:top">${escapeHtml(label)}</th><td style="padding:4px 0">${escapeHtml(value)}</td></tr>`).join("\n")}
</table>
${input.message ? `<p style="white-space:pre-wrap;margin:16px 0;padding:8px 12px;border-left:3px solid #D97A3A">${escapeHtml(input.message)}</p>` : ""}
<p><a href="${escapeHtml(link)}">Open the request</a></p>
</div>`,
    });
    return true;
  } catch (error) {
    console.error("Could not email the portal quote request", error);
    return false;
  }
}
