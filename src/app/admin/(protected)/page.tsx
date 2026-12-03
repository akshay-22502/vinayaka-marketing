import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/admin/require-admin";
import { inboxReady, unreadCount } from "@/lib/email/imap";
import { loadEmailStats } from "@/lib/campaigns/email-stats";
import { formatRate, type EmailStats } from "@/lib/campaigns/open-tracking";

export const metadata: Metadata = { title: "Dashboard" };

function StatCard({
  href,
  label,
  value,
  hint,
  testId,
}: {
  href: string;
  label: string;
  value: number | string;
  hint: string;
  testId: string;
}) {
  return (
    <Link
      href={href}
      className="block rounded-lg border border-slate-200 bg-white p-5 shadow-sm transition-colors hover:border-navy/40 hover:bg-slate-50"
    >
      <span className="block text-sm font-semibold text-slate-700">{label}</span>
      <span data-testid={testId} className="mt-2 block text-4xl font-bold tabular-nums text-navy">
        {value}
      </span>
      <span className="mt-1 block text-sm text-slate-600">{hint}</span>
    </Link>
  );
}

/** Campaign email counts. A failed lookup shows a short message instead of breaking the dashboard. */
async function campaignEmailStats(supabase: Awaited<ReturnType<typeof requireAdmin>>["supabase"]): Promise<EmailStats | null> {
  try {
    return (await loadEmailStats(supabase)).total;
  } catch (error) {
    console.error(error);
    return null;
  }
}

/** Unread emails in info@, read live from the mailbox (inside Suspense, so a slow server never holds up the page). */
async function UnreadEmailsCard() {
  let value: number | string = "–";
  let hint = "In the info@ inbox";
  if (!inboxReady()) hint = "Inbox not set up yet";
  else {
    try {
      value = await unreadCount();
    } catch (error) {
      console.error("Could not count unread emails", error);
      hint = "Could not reach the mailbox";
    }
  }
  return <StatCard href="/admin/inbox" label="Unread emails" value={value} hint={hint} testId="count-unread-emails" />;
}

export default async function DashboardPage() {
  const { supabase } = await requireAdmin();

  // Counted with the admin's own session: row level security lets admins see every row.
  const [newQuotes, publishedProducts, emails] = await Promise.all([
    supabase.from("quote_requests").select("id", { count: "exact", head: true }).eq("status", "new"),
    supabase.from("products").select("id", { count: "exact", head: true }).eq("published", true),
    campaignEmailStats(supabase),
  ]);
  const untracked = emails ? emails.sent - emails.tracked : 0;
  if (newQuotes.error) throw new Error(`Could not count new quote requests: ${newQuotes.error.message}`);
  if (publishedProducts.error) throw new Error(`Could not count published products: ${publishedProducts.error.message}`);

  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight text-navy sm:text-3xl">Dashboard</h1>
      <p className="mt-1 text-slate-600">What needs attention, and what is live on the site.</p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          href="/admin/quotes?status=new"
          label="New quote requests"
          value={newQuotes.count ?? 0}
          hint="Waiting for a first reply"
          testId="count-new-quotes"
        />
        <Suspense fallback={<StatCard href="/admin/inbox" label="Unread emails" value="…" hint="Opening the mailbox" testId="count-unread-emails" />}>
          <UnreadEmailsCard />
        </Suspense>
        <StatCard
          href="/admin/products"
          label="Published products"
          value={publishedProducts.count ?? 0}
          hint="Visible to visitors on the site"
          testId="count-published-products"
        />
      </div>

      <section aria-labelledby="emails-heading" className="mt-10">
        <h2 id="emails-heading" className="text-lg font-semibold text-navy">
          Campaign emails
        </h2>
        {emails === null ? (
          <p className="mt-3 text-slate-600">The email counts could not be loaded. Reload the page to try again.</p>
        ) : (
          <>
            <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
              <StatCard href="/admin/campaigns" label="Emails sent" value={emails.sent} hint="By all campaigns" testId="count-emails-sent" />
              <StatCard
                href="/admin/campaigns"
                label="Opened"
                value={emails.opened}
                hint={untracked > 0 ? `Of ${emails.tracked} tracked emails` : "Emails opened at least once"}
                testId="count-emails-opened"
              />
              <StatCard href="/admin/campaigns" label="Open rate" value={formatRate(emails.openRate)} hint={emails.tracked > 0 ? "Opened ÷ tracked emails" : "No tracked emails yet"} testId="email-open-rate" />
              <StatCard
                href="/admin/campaigns"
                label="Clicked"
                value={emails.clicked}
                hint={emails.tracked > 0 ? `${formatRate(emails.clickRate)} clicked a link to the site` : "No tracked emails yet"}
                testId="count-emails-clicked"
              />
            </div>
            <p className="mt-3 max-w-3xl text-sm text-slate-600">
              Opens are approximate: Apple Mail opens every email by itself when it arrives, and some inboxes block images, so read the
              open rate as a rough guide. Clicks are more reliable.
              {untracked > 0
                ? ` ${untracked} ${untracked === 1 ? "email was" : "emails were"} sent before open tracking was added, so ${untracked === 1 ? "it is" : "they are"} left out of the opened and clicked counts.`
                : ""}
            </p>
          </>
        )}
      </section>
    </>
  );
}
