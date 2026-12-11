import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/admin/PageHeader";
import { QuotationEmailForm } from "@/components/admin/QuotationEmailForm";
import { firstEmail } from "@/lib/admin/campaigns";
import { loadQuotationOptions, quotationOptionLabel } from "@/lib/admin/quotation-options";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import { campaignFrom } from "@/lib/campaigns/sender";
import { mailboxSendingReady } from "@/lib/email/reply";
import { sendQuotationEmail } from "../../actions";

export const metadata: Metadata = { title: "Email quotation" };
export const maxDuration = 60;

type Props = { params: Promise<{ id: string }> };

/** Email a quotation to any address, with its PDF attached and a short message filled in. */
export default async function EmailQuotationPage({ params }: Props) {
  const { supabase } = await requireAdmin("quotations", "view");
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();

  const found = await supabase.from("sales_quotations").select("id, quote_number, company, contact_person, email, buyer_id").eq("id", id).maybeSingle();
  if (found.error) throw new Error(`Could not load the quotation: ${found.error.message}`);
  if (!found.data) notFound();
  const quote = found.data as { id: string; quote_number: string; company: string; contact_person: string; email: string; buyer_id: string | null };

  const [buyerResult, peopleResult, quotations] = await Promise.all([
    quote.buyer_id ? supabase.from("wholesale_buyers").select("email").eq("id", quote.buyer_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    quote.buyer_id ? supabase.from("people").select("email").eq("buyer_id", quote.buyer_id) : Promise.resolve({ data: [], error: null }),
    loadQuotationOptions(supabase, { buyerIds: quote.buyer_id ? [quote.buyer_id] : [] }),
  ]);
  const suggestions = [
    ...new Set(
      [quote.email, (buyerResult.data as { email: string } | null)?.email ?? "", ...((peopleResult.data ?? []) as { email: string }[]).map((person) => person.email)]
        .map((field) => firstEmail(field ?? ""))
        .filter((address): address is string => Boolean(address)),
    ),
  ];

  const label = quotationOptionLabel(quote);
  const name = quote.contact_person.replace(/\s*\(.*\)\s*$/, "").trim();
  const initialBody = `Dear ${name || "Sir/Madam"},\n\nPlease find attached our quotation ${quote.quote_number}.\n\nPlease let us know if you have any questions.\n\nBest regards,\nTerraTechBharat`;

  return (
    <>
      <Link href={`/admin/quotations/${quote.id}`} className="text-sm font-semibold text-navy underline underline-offset-4">
        Back to {quote.quote_number}
      </Link>
      <div className="mt-3">
        <PageHeader title="Send by email" intro={`${quote.quote_number} for ${quote.company}. The PDF is attached.`} />
      </div>
      <div className="mt-6 max-w-2xl">
        {mailboxSendingReady() ? (
          <QuotationEmailForm
            quotationId={quote.id}
            from={campaignFrom()}
            initialTo={suggestions[0] ?? ""}
            suggestions={suggestions}
            initialSubject={`Quotation ${quote.quote_number} from TerraTechBharat`}
            initialBody={initialBody}
            quotations={quotations.some((entry) => entry.id === quote.id) ? quotations : [{ id: quote.id, label }, ...quotations]}
            initialAttachments={[{ kind: "quotation", id: quote.id, name: label }]}
            action={sendQuotationEmail}
          />
        ) : (
          <p role="alert" className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
            Sending is off until email sending is set up (SMTP_PASSWORD on Vercel).
          </p>
        )}
        <p className="mt-6 text-sm text-slate-700">
          Answering an email they sent?{" "}
          <Link href={`/admin/inbox?attach=${quote.id}`} className="font-semibold text-navy underline underline-offset-4">
            Reply to an email instead
          </Link>
          , so it stays in the same conversation.
        </p>
      </div>
    </>
  );
}
