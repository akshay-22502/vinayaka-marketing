import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/admin/PageHeader";
import { allows, canView, seesAllCountries, type AdminSection, type NeededLevel } from "@/lib/admin/access";
import { requireAdmin } from "@/lib/admin/require-admin";
import { inboxReady, unreadCount } from "@/lib/email/imap";
import { loadEmailStats } from "@/lib/campaigns/email-stats";
import { formatRate, type EmailStats } from "@/lib/campaigns/open-tracking";
import { CALL_LOG_LABELS, CALL_LOG_STATUSES } from "@/lib/admin/buyer-logs";
import { calledHref, calledPercent, leftToCallHref, loadCallProgress, type CallProgress, type CallProgressRow } from "@/lib/admin/call-progress";

export const metadata: Metadata = { title: "Dashboard" };

// The jobs done most often from a phone, one tap from the dashboard.
const SHORTCUTS = [
  { label: "New buyer", href: "/admin/buyers/new", section: "buyers", needs: "edit" },
  { label: "Buyers to call", href: "/admin/buyers?has=phone&called=no", section: "buyers", needs: "view" },
  { label: "New quotation", href: "/admin/quotations/new", section: "quotations", needs: "edit" },
  { label: "New campaign", href: "/admin/campaigns/new", section: "campaigns", needs: "edit" },
] as const satisfies readonly { label: string; href: string; section: AdminSection; needs: NeededLevel }[];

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
      className="block rounded-xl border border-[var(--admin-rule)] bg-white p-4 transition-colors hover:border-navy/40 sm:p-5"
    >
      <span className="block text-sm font-semibold text-slate-700">{label}</span>
      <span data-testid={testId} className="mt-1.5 block text-3xl font-bold tabular-nums text-navy sm:text-4xl">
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

/** Buyer call counts per country. A failed lookup shows a short message instead of breaking the dashboard. */
async function buyerCallProgress(supabase: Awaited<ReturnType<typeof requireAdmin>>["supabase"]): Promise<CallProgress | null> {
  try {
    return await loadCallProgress(supabase);
  } catch (error) {
    console.error(error);
    return null;
  }
}

/** One country's line: name, called of total with a bar, and links to the buyers called and left. */
function CallProgressLine({ row, strong = false }: { row: CallProgressRow; strong?: boolean }) {
  const percent = calledPercent(row);
  const key = row.country || "all";
  return (
    <li data-testid={`calls-${key}`} className={`px-4 py-3 sm:px-5 ${strong ? "bg-slate-50" : ""}`}>
      <div className="flex items-baseline justify-between gap-3">
        <span className={`text-[0.95rem] text-slate-900 ${strong ? "font-bold" : "font-semibold"}`}>{row.name}</span>
        <span className="text-sm tabular-nums text-slate-600">
          <span data-testid={`calls-${key}-called`} className="font-semibold text-navy">{row.called}</span> of {row.total} called
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={`${row.name}: ${percent}% called`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200"
      >
        <div className="h-full rounded-full bg-orange" style={{ width: `${percent}%` }} />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <Link href={leftToCallHref(row.country)} prefetch={false} className="font-semibold text-navy underline-offset-2 hover:underline">
          <span data-testid={`calls-${key}-left`} className="tabular-nums">{row.left}</span> left to call
        </Link>
        {row.left > 0 ? (
          <Link href={leftToCallHref(row.country, true)} prefetch={false} className="text-slate-600 underline-offset-2 hover:underline">
            <span data-testid={`calls-${key}-left-number`} className="tabular-nums">{row.leftWithNumber}</span> with a number
          </Link>
        ) : null}
      </div>
      <ul aria-label={`${row.name}: results of the latest call`} className="mt-2 grid grid-cols-4 gap-1.5 text-center">
        {CALL_LOG_STATUSES.map((status) => (
          <li key={status}>
            <Link
              href={calledHref(row.country, status)}
              prefetch={false}
              className={`block rounded-md border px-1 py-1.5 hover:border-navy/40 ${row.outcomes[status] > 0 ? "border-[var(--admin-rule)] bg-white" : "border-transparent bg-slate-50"}`}
            >
              <span data-testid={`calls-${key}-${status}`} className={`block text-base font-bold tabular-nums ${row.outcomes[status] > 0 ? "text-navy" : "text-slate-500"}`}>
                {row.outcomes[status]}
              </span>
              <span className="block text-[0.7rem] leading-tight text-slate-600">{CALL_LOG_LABELS[status]}</span>
            </Link>
          </li>
        ))}
      </ul>
    </li>
  );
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

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function DashboardPage({ searchParams }: Props) {
  const { supabase, access } = await requireAdmin();
  const denied = (await searchParams).denied !== undefined;
  const showQuotes = canView(access, "quotes");
  const showProducts = canView(access, "products");
  const showCampaigns = canView(access, "campaigns");
  const showCalls = canView(access, "buyers");
  // The unread count is of the whole mailbox, so only for those who see every country's emails.
  const showUnread = canView(access, "inbox") && seesAllCountries(access);
  const shortcuts = SHORTCUTS.filter((shortcut) => allows(access, shortcut.section, shortcut.needs));

  // Counted with the admin's own session: row level security counts only the rows they may see.
  const none = { count: 0, error: null };
  const [newQuotes, publishedProducts, emails, calls] = await Promise.all([
    showQuotes ? supabase.from("quote_requests").select("id", { count: "exact", head: true }).eq("status", "new") : none,
    showProducts ? supabase.from("products").select("id", { count: "exact", head: true }).eq("published", true) : none,
    showCampaigns ? campaignEmailStats(supabase) : null,
    showCalls ? buyerCallProgress(supabase) : null,
  ]);
  const untracked = emails ? emails.sent - emails.tracked : 0;
  if (newQuotes.error) throw new Error(`Could not count new quote requests: ${newQuotes.error.message}`);
  if (publishedProducts.error) throw new Error(`Could not count published products: ${publishedProducts.error.message}`);

  return (
    <>
      <PageHeader title="Dashboard" intro={access.isSuper ? "What needs attention, and what is live on the site." : `Welcome${access.name ? `, ${access.name}` : ""}.`} />

      {denied ? (
        <p role="alert" className="mt-4 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
          You do not have access to that page or action. Ask Akshay if you need it.
        </p>
      ) : null}

      <nav aria-label="Shortcuts" className="-mx-4 mt-5 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
        {shortcuts.map((shortcut) => (
          <Link key={shortcut.href} href={shortcut.href} prefetch={false} className="btn-sm shrink-0 whitespace-nowrap">
            {shortcut.label}
          </Link>
        ))}
      </nav>

      <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        {showQuotes ? (
          <StatCard
            href="/admin/quotes?status=new"
            label="New quote requests"
            value={newQuotes.count ?? 0}
            hint="Waiting for a first reply"
            testId="count-new-quotes"
          />
        ) : null}
        {showUnread ? (
          <Suspense fallback={<StatCard href="/admin/inbox" label="Unread emails" value="…" hint="Opening the mailbox" testId="count-unread-emails" />}>
            <UnreadEmailsCard />
          </Suspense>
        ) : null}
        {showProducts ? (
          <StatCard
            href="/admin/products"
            label="Published products"
            value={publishedProducts.count ?? 0}
            hint="Visible to visitors on the site"
            testId="count-published-products"
          />
        ) : null}
      </div>

      {showCalls ? (
        <section aria-labelledby="calls-heading" className="mt-8">
          <h2 id="calls-heading" className="text-lg font-semibold text-navy">
            Calls by country
          </h2>
          {calls === null ? (
            <p className="mt-3 text-slate-600">The call counts could not be loaded. Reload the page to try again.</p>
          ) : calls.countries.length === 0 ? (
            <p className="mt-3 text-slate-600">No buyers yet.</p>
          ) : (
            <>
              <ul className="mt-3 divide-y divide-[var(--admin-rule)] overflow-hidden rounded-xl border border-[var(--admin-rule)] bg-white">
                {calls.countries.length > 1 ? <CallProgressLine row={calls.total} strong /> : null}
                {calls.countries.map((row) => (
                  <CallProgressLine key={row.country || "none"} row={row} />
                ))}
              </ul>
              <p className="mt-3 max-w-3xl text-sm text-slate-600">
                A company counts as called once a call or WhatsApp call is logged on it. The four boxes count companies by the result
                of their latest call; tap one to see them. Every African country is counted under All Africa. Scam companies are left
                out.
              </p>
            </>
          )}
        </section>
      ) : null}

      {showCampaigns ? (
      <section aria-labelledby="emails-heading" className="mt-8">
        <h2 id="emails-heading" className="text-lg font-semibold text-navy">
          Campaign emails
        </h2>
        {emails === null ? (
          <p className="mt-3 text-slate-600">The email counts could not be loaded. Reload the page to try again.</p>
        ) : (
          <>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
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
      ) : null}
    </>
  );
}
