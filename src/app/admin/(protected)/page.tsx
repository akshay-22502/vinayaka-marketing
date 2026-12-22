import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { BuyerStrata } from "@/components/admin/BuyerStrata";
import { PageHeader } from "@/components/admin/PageHeader";
import { allows, canView, seesAllCountries, type AdminSection, type NeededLevel } from "@/lib/admin/access";
import { buyersHref } from "@/lib/admin/buyers";
import { requireAdmin } from "@/lib/admin/require-admin";
import { inboxReady, unreadCount } from "@/lib/email/imap";
import { loadEmailStats } from "@/lib/campaigns/email-stats";
import { formatRate } from "@/lib/campaigns/open-tracking";
import { CALL_LOG_LABELS, CALL_LOG_STATUSES } from "@/lib/admin/buyer-logs";
import { calledHref, calledPercent, leftToCallHref, loadCallProgress, type CallProgressRow } from "@/lib/admin/call-progress";
import { todayInIndia } from "@/lib/admin/quotations";
import { loadBuyerStages, loadCallBacks, loadNewQuotes, loadOpenQuotations } from "@/lib/admin/today";
import { countryName, formatDateIst } from "@/lib/format";

export const metadata: Metadata = { title: "Dashboard" };

// The things made most often, one tap from the dashboard.
const SHORTCUTS = [
  { label: "New quotation", href: "/admin/quotations/new", section: "quotations", needs: "edit" },
  { label: "New buyer", href: "/admin/buyers/new", section: "buyers", needs: "edit" },
  { label: "New campaign", href: "/admin/campaigns/new", section: "campaigns", needs: "edit" },
] as const satisfies readonly { label: string; href: string; section: AdminSection; needs: NeededLevel }[];

type Supabase = Awaited<ReturnType<typeof requireAdmin>>["supabase"];

/** One line of "Waiting for you": how many, what it is, the first names, and the way to all of them. */
function WaitingRow({ href, label, value, testId, quiet, children }: { href: string; label: string; value: number | string; testId: string; quiet?: string; children?: ReactNode }) {
  const nothing = value === 0;
  return (
    <li className="grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-3 border-b border-rule py-4 sm:grid-cols-[4.5rem_minmax(0,1fr)]">
      <span data-testid={testId} className={`font-site text-[2rem] leading-none font-extrabold tracking-[-0.03em] sm:text-[2.5rem] ${nothing ? "text-rule-strong" : "text-navy"}`}>
        {value}
      </span>
      <div className="min-w-0 sm:pt-1">
        <Link href={href} prefetch={false} className="font-semibold text-navy underline decoration-rule-strong underline-offset-4 hover:decoration-navy">
          {label}
        </Link>
        {nothing || !children ? quiet ? <p className="mt-1 text-sm text-mute">{quiet}</p> : null : children}
      </div>
    </li>
  );
}

/** The first few names on a waiting line, each opening its own page. */
function Names({ items }: { items: readonly { href: string; name: string; note: string; late?: boolean }[] }) {
  return (
    <ul className="mt-2 space-y-1 text-sm">
      {items.map((item) => (
        <li key={item.href} className="flex items-baseline justify-between gap-4">
          <Link href={item.href} prefetch={false} className="min-w-0 truncate text-ink hover:text-navy hover:underline hover:underline-offset-4">
            {item.name}
          </Link>
          <span className={`shrink-0 tabular-nums ${item.late ? "font-semibold text-red-700" : "text-mute"}`}>{item.note}</span>
        </li>
      ))}
    </ul>
  );
}

/** A part of the dashboard that failed to load is left out with a line in the log, never the whole page. */
async function orNull<T>(load: Promise<T>): Promise<T | null> {
  try {
    return await load;
  } catch (error) {
    console.error(error);
    return null;
  }
}

/** "19 Dec" for a date without a time, short enough to sit beside a name on a phone. */
function shortDay(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

/** "22 December 2026" for a date without a time. */
function dayText(date: string): string {
  return formatDateIst(`${date}T12:00:00+05:30`);
}

/** One country's line: called of total with a bar, the ones left, and the results of the latest calls. */
function CallProgressLine({ row, strong = false }: { row: CallProgressRow; strong?: boolean }) {
  const percent = calledPercent(row);
  const key = row.country || "all";
  return (
    <li data-testid={`calls-${key}`} className="grid gap-x-8 gap-y-3 border-b border-rule py-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-center">
      <div>
        <div className="flex items-baseline justify-between gap-3">
          <span className={`text-navy ${strong ? "font-bold" : "font-semibold"}`}>{row.name}</span>
          <span className="text-sm tabular-nums text-mute">
            <span data-testid={`calls-${key}-called`} className="font-semibold text-navy">{row.called}</span> of {row.total} called
          </span>
        </div>
        <div
          role="progressbar"
          aria-label={`${row.name}: ${percent}% called`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="mt-2 h-2 bg-tint"
        >
          <div className="h-full rounded-r-[3px] bg-copper" style={{ width: `${percent}%` }} />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <Link href={leftToCallHref(row.country)} prefetch={false} className="font-semibold text-navy underline-offset-4 hover:underline">
            <span data-testid={`calls-${key}-left`} className="tabular-nums">{row.left}</span> left to call
          </Link>
          {row.left > 0 ? (
            <Link href={leftToCallHref(row.country, true)} prefetch={false} className="text-mute underline-offset-4 hover:underline">
              <span data-testid={`calls-${key}-left-number`} className="tabular-nums">{row.leftWithNumber}</span> with a number
            </Link>
          ) : null}
        </div>
      </div>
      <ul aria-label={`${row.name}: results of the latest call`} className="grid grid-cols-4">
        {CALL_LOG_STATUSES.map((status) => (
          <li key={status} className="border-l border-rule first:border-l-0 lg:first:border-l">
            <Link href={calledHref(row.country, status)} prefetch={false} className="block px-2 py-1 hover:bg-tint sm:px-4">
              <span data-testid={`calls-${key}-${status}`} className={`block font-site text-xl font-bold ${row.outcomes[status] > 0 ? "text-navy" : "text-slate-400"}`}>
                {row.outcomes[status]}
              </span>
              <span className="block text-xs leading-tight text-mute">{CALL_LOG_LABELS[status]}</span>
            </Link>
          </li>
        ))}
      </ul>
    </li>
  );
}

/** Unread emails in info@, read live from the mailbox (inside Suspense, so a slow server never holds up the page). */
async function UnreadEmails() {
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
  return <WaitingRow href="/admin/inbox" label="Unread emails" value={value} quiet={hint} testId="count-unread-emails" />;
}

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function DashboardPage({ searchParams }: Props) {
  const { supabase, access } = await requireAdmin();
  const denied = (await searchParams).denied !== undefined;
  const showQuotes = canView(access, "quotes");
  const showProducts = canView(access, "products");
  const showCampaigns = canView(access, "campaigns");
  // The unread count is of the whole mailbox, so only for those who see every country's emails.
  const showUnread = canView(access, "inbox") && seesAllCountries(access);
  const shortcuts = SHORTCUTS.filter((shortcut) => allows(access, shortcut.section, shortcut.needs));

  const showBuyers = canView(access, "buyers");
  const showQuotations = canView(access, "quotations");
  const today = todayInIndia();

  const [newQuotes, publishedProducts, emails, calls, callBacks, stages, openQuotations] = await Promise.all([
    showQuotes ? loadNewQuotes(supabase) : null,
    showProducts ? countPublishedProducts(supabase) : null,
    showCampaigns ? orNull(loadEmailStats(supabase).then((stats) => stats.total)) : null,
    showBuyers ? orNull(loadCallProgress(supabase)) : null,
    showBuyers ? orNull(loadCallBacks(supabase, today)) : null,
    showBuyers ? orNull(loadBuyerStages(supabase)) : null,
    showQuotations ? orNull(loadOpenQuotations(supabase)) : null,
  ]);
  const untracked = emails ? emails.sent - emails.tracked : 0;

  return (
    <>
      <PageHeader
        title="Dashboard"
        intro={access.isSuper || !access.name ? dayText(today) : `Welcome, ${access.name}. ${dayText(today)}`}
        action={
          shortcuts.length > 0 ? (
            <nav aria-label="Shortcuts" className="flex flex-wrap gap-2">
              {shortcuts.map((shortcut, index) => (
                <Link key={shortcut.href} href={shortcut.href} prefetch={false} className={index === 0 ? "btn btn-primary" : `btn-sm ${index > 1 ? "max-sm:hidden" : ""}`}>
                  {shortcut.label}
                </Link>
              ))}
            </nav>
          ) : null
        }
      />

      {denied ? (
        <p role="alert" className="mt-4 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
          You do not have access to that page or action. Ask Akshay if you need it.
        </p>
      ) : null}

      <div className="record">
        <section aria-labelledby="waiting-heading" className="record-main">
          <h2 id="waiting-heading" className="admin-h2">
            Waiting for you
          </h2>
          <ul className="mt-3 border-t-2 border-navy">
            {newQuotes ? (
              <WaitingRow href="/admin/quotes?status=new" label="New quote requests" value={newQuotes.count} testId="count-new-quotes" quiet="Every request has had a first reply.">
                <Names
                  items={newQuotes.first.map((quote) => ({
                    href: `/admin/quotes/${quote.id}`,
                    name: [quote.name, quote.company, countryName(quote.country)].filter(Boolean).join(", "),
                    note: shortDay(todayInIndia(new Date(quote.created_at))),
                  }))}
                />
              </WaitingRow>
            ) : null}
            {callBacks ? (
              <WaitingRow href={buyersHref({ callLog: "call_back", scam: "hide" })} label="Buyers to call back" value={callBacks.count} testId="count-call-backs" quiet="No call back is due today.">
                <Names
                  items={callBacks.first.map((buyer) => ({
                    href: `/admin/buyers/${buyer.id}?tab=calls#activity`,
                    name: buyer.company,
                    note: buyer.call_back_on === today ? "Today" : `Due ${shortDay(buyer.call_back_on)}`,
                    late: buyer.call_back_on < today,
                  }))}
                />
              </WaitingRow>
            ) : null}
            {showUnread ? (
              <Suspense fallback={<WaitingRow href="/admin/inbox" label="Unread emails" value="…" quiet="Opening the mailbox" testId="count-unread-emails" />}>
                <UnreadEmails />
              </Suspense>
            ) : null}
            {openQuotations ? (
              <WaitingRow href="/admin/quotations?status=sent" label="Quotations without an answer" value={openQuotations.count} testId="count-open-quotations" quiet="No sent quotation is waiting for an answer.">
                <Names
                  items={openQuotations.first.map((quotation) => ({
                    href: `/admin/quotations/${quotation.id}`,
                    name: `${quotation.company}, ${quotation.quote_number}`,
                    note: !quotation.valid_until ? "No end date" : quotation.valid_until < today ? `Ran out ${shortDay(quotation.valid_until)}` : `Valid until ${shortDay(quotation.valid_until)}`,
                    late: quotation.valid_until !== null && quotation.valid_until < today,
                  }))}
                />
              </WaitingRow>
            ) : null}
          </ul>
        </section>

        {stages ? (
          <section aria-labelledby="stages-heading" className="record-side">
            <h2 id="stages-heading" className="admin-h2">
              Where your buyers stand
            </h2>
            <BuyerStrata counts={stages} />
          </section>
        ) : null}
      </div>

      {showBuyers ? (
        <section aria-labelledby="calls-heading" className="mt-12">
          <h2 id="calls-heading" className="admin-h2">
            Calls by country
          </h2>
          {calls === null ? (
            <p className="mt-3 text-mute">The call counts could not be loaded. Reload the page to try again.</p>
          ) : calls.countries.length === 0 ? (
            <p className="mt-3 text-mute">No buyers yet.</p>
          ) : (
            <>
              <ul className="mt-3 border-t-2 border-navy">
                {calls.countries.length > 1 ? <CallProgressLine row={calls.total} strong /> : null}
                {calls.countries.map((row) => (
                  <CallProgressLine key={row.country || "none"} row={row} />
                ))}
              </ul>
              <p className="mt-3 max-w-[75ch] text-sm text-mute">
                A company counts as called once a call or WhatsApp call is logged on it. The four numbers count companies by the
                result of their latest call; tap one to see them. Every African country is under All Africa. Scam companies are left
                out.
              </p>
            </>
          )}
        </section>
      ) : null}

      {showCampaigns ? (
        <section aria-labelledby="emails-heading" className="mt-12">
          <h2 id="emails-heading" className="admin-h2">
            Campaign emails
          </h2>
          {emails === null ? (
            <p className="mt-3 text-mute">The email counts could not be loaded. Reload the page to try again.</p>
          ) : (
            <>
              <dl className="mt-3 grid grid-cols-2 border-t-2 border-b border-t-navy border-b-rule sm:grid-cols-4">
                <Figure label="Emails sent" value={emails.sent} hint="By all campaigns" testId="count-emails-sent" />
                <Figure label="Opened" value={emails.opened} hint={untracked > 0 ? `Of ${emails.tracked} tracked emails` : "At least once"} testId="count-emails-opened" />
                <Figure label="Open rate" value={formatRate(emails.openRate)} hint={emails.tracked > 0 ? "Opened out of tracked" : "No tracked emails yet"} testId="email-open-rate" />
                <Figure label="Clicked" value={emails.clicked} hint={emails.tracked > 0 ? `${formatRate(emails.clickRate)} went to the site` : "No tracked emails yet"} testId="count-emails-clicked" />
              </dl>
              <p className="mt-3 max-w-[75ch] text-sm text-mute">
                Opens are approximate: Apple Mail opens every email by itself when it arrives, and some inboxes block images, so read the
                open rate as a rough guide. Clicks are more reliable.
                {untracked > 0
                  ? ` ${untracked} ${untracked === 1 ? "email was" : "emails were"} sent before open tracking was added, so ${untracked === 1 ? "it is" : "they are"} left out of the opened and clicked counts.`
                  : ""}{" "}
                <Link href="/admin/campaigns" className="font-semibold text-navy underline decoration-rule-strong underline-offset-4 hover:decoration-navy">
                  Open campaigns
                </Link>
              </p>
            </>
          )}
        </section>
      ) : null}

      {publishedProducts !== null ? (
        <p className="mt-12 border-t border-rule pt-4 text-sm text-mute">
          <span data-testid="count-published-products" className="font-semibold tabular-nums text-navy">{publishedProducts}</span>{" "}
          {publishedProducts === 1 ? "product is" : "products are"} published on the website.{" "}
          <Link href="/admin/products" className="font-semibold text-navy underline decoration-rule-strong underline-offset-4 hover:decoration-navy">
            Edit products
          </Link>
        </p>
      ) : null}
    </>
  );
}

function Figure({ label, value, hint, testId }: { label: string; value: number | string; hint: string; testId: string }) {
  return (
    <div className="border-rule py-4 pr-3 odd:border-r even:pl-4 sm:border-r sm:pl-4 sm:first:pl-0 sm:last:border-r-0">
      <dt className="text-sm font-semibold text-ink">{label}</dt>
      <dd>
        <span data-testid={testId} className="mt-1 block font-site text-[2rem] leading-none font-extrabold tracking-[-0.03em] text-navy">
          {value}
        </span>
        <span className="mt-1.5 block text-sm text-mute">{hint}</span>
      </dd>
    </div>
  );
}

async function countPublishedProducts(supabase: Supabase): Promise<number> {
  const { count, error } = await supabase.from("products").select("id", { count: "exact", head: true }).eq("published", true);
  if (error) throw new Error(`Could not count published products: ${error.message}`);
  return count ?? 0;
}
