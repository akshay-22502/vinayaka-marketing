import "server-only";
import { env } from "@/lib/env";
import { createMailer } from "@/lib/quote/mailer";

/** The supplier portal sign-in link for an address, as put in invite emails. */
export function supplierLoginUrl(email: string): string {
  return `${env.NEXT_PUBLIC_SITE_URL}/supplier/login?email=${encodeURIComponent(email)}`;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Emails the supplier portal invitation with the sign-in link. Throws when it cannot be sent. */
export async function sendSupplierInvite(to: { email: string; name: string }, supplier: string): Promise<void> {
  const link = supplierLoginUrl(to.email);
  const hello = to.name.trim() ? `Dear ${to.name.trim()},` : "Hello,";
  await createMailer().send({
    to: to.email,
    subject: `Your TerraTechBharat supplier portal login for ${supplier}`,
    text: [
      hello,
      "",
      `You now have a login to the TerraTechBharat supplier portal for ${supplier}.`,
      "There you can keep your prices for the products you supply us up to date. Please update them whenever they change.",
      "",
      `Sign in here: ${link}`,
      "There is no password: we email you a 6-digit code each time you sign in.",
      "",
      "TerraTechBharat",
    ].join("\n"),
    html: `<div style="font-family:Arial,sans-serif;color:#1e293b;font-size:15px;line-height:1.6;max-width:560px">
<p>${escapeHtml(hello)}</p>
<p>You now have a login to the TerraTechBharat supplier portal for <strong>${escapeHtml(supplier)}</strong>.</p>
<p>There you can keep your prices for the products you supply us up to date. Please update them whenever they change.</p>
<p style="margin:24px 0"><a href="${escapeHtml(link)}" style="background:#D97A3A;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:6px;display:inline-block">Sign in to the supplier portal</a></p>
<p style="color:#475569">There is no password: we email you a 6-digit code each time you sign in.</p>
<p>TerraTechBharat</p>
</div>`,
  });
}
