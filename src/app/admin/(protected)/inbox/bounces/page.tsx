import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/admin/PageHeader";
import { MarkBouncedButton, type BounceItem } from "@/components/admin/inbox/MarkBouncedButton";
import { shortDate } from "@/components/admin/inbox/InboxParts";
import { seesAllCountries } from "@/lib/admin/access";
import { requireAdmin } from "@/lib/admin/require-admin";
import { loadBounceRecords } from "@/lib/email/bounce-targets";
import { buildBounceIndex, collectBounces, type BounceRow } from "@/lib/email/bounces";
import { INBOX_NOT_CONFIGURED_MESSAGE, INBOX_UNREACHABLE_MESSAGE, inboxReady, scanBounces } from "@/lib/email/imap";
import { markBounced } from "../actions";

export const metadata: Metadata = { title: "Bounced emails" };
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const DAY_CHOICES = [3, 7, 14, 30] as const;

function days(value: string | string[] | undefined): number {
  const number = Number(Array.isArray(value) ? value[0] : value);
  return (DAY_CHOICES as readonly number[]).includes(number) ? number : 7;
}

const pill = "inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold";

/** The buyer records on a bounced address that can still be marked. */
function markable(row: BounceRow): BounceItem[] {
  return row.targets
    .filter((target) => target.kind === "buyer" && !target.alreadyBounced)
    .map((target) => ({ buyerId: target.id, address: row.address, reason: row.reason }));
}

/** Admin > Inbox > Bounced emails: addresses our emails could not reach, and who they belong to. */
export default async function BouncesPage({ searchParams }: Props) {
  const { supabase, access } = await requireAdmin("inbox", "view");
  const period = days((await searchParams).days);

  if (!inboxReady()) {
    return (
      <>
        <PageHeader title="Bounced emails" intro="Emails that could not be delivered." />
        <p role="alert" className="mt-6 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
          {INBOX_NOT_CONFIGURED_MESSAGE}
        </p>
      </>
    );
  }

  let rows: BounceRow[] | null = null;
  let scanned = 0;
  try {
    const [scan, records] = await Promise.all([scanBounces(period), loadBounceRecords(supabase)]);
    scanned = scan.scanned;
    // A team member limited to some countries only sees the addresses of their own buyers and suppliers.
    rows = collectBounces(scan.messages, buildBounceIndex(records), !seesAllCountries(access));
  } catch (error) {
    console.error("Could not check for bounced emails", error);
  }

  const toMark = rows ? rows.flatMap(markable) : [];

  return (
    <>
      <Link href="/admin/inbox" className="text-sm font-semibold text-navy underline underline-offset-4">
        Back to Inbox
      </Link>
      <div className="mt-3">
        <PageHeader title="Bounced emails" intro="Failure notices in the Inbox: emails we sent that the other server refused." />
      </div>

      <nav aria-label="Period" className="mt-5 flex flex-wrap gap-2">
        {DAY_CHOICES.map((choice) => (
          <Link
            key={choice}
            href={`/admin/inbox/bounces?days=${choice}`}
            aria-current={choice === period ? "page" : undefined}
            className={`${pill} ${choice === period ? "border-navy bg-navy text-white" : "border-slate-300 bg-white text-slate-800 hover:bg-slate-100"}`}
          >
            Last {choice} days
          </Link>
        ))}
      </nav>

      {!rows ? (
        <p role="alert" className="mt-6 rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          {INBOX_UNREACHABLE_MESSAGE}
        </p>
      ) : rows.length === 0 ? (
        <p className="mt-6 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-700">
          No bounced emails found in the last {period} days ({scanned} emails checked).
        </p>
      ) : (
        <>
          <p className="mt-5 text-sm text-slate-700" data-testid="bounce-summary">
            {rows.length} {rows.length === 1 ? "address" : "addresses"} bounced in the last {period} days ({scanned} emails checked).
            Marking a buyer as bounced adds “Bounced” to their Email log and keeps campaigns from emailing them again.
          </p>
          {toMark.length > 1 ? (
            <div className="mt-3">
              <MarkBouncedButton items={toMark} label={`Mark all ${toMark.length} buyers as bounced`} doneLabel="Marked as bounced." primary action={markBounced} />
            </div>
          ) : null}

          <ul className="mt-5 divide-y divide-slate-200 border-y border-slate-200" data-testid="bounce-list">
            {rows.map((row) => {
              const items = markable(row);
              return (
                <li key={row.address} className="py-4">
                  <p className="font-semibold text-slate-900 [overflow-wrap:anywhere]">{row.address}</p>
                  <p className="mt-0.5 text-sm text-slate-600 [overflow-wrap:anywhere]">
                    {row.permanent ? "Permanent failure" : "Temporary failure"} · {shortDate(row.date)} · {row.reason}
                  </p>
                  <ul className="mt-2 flex flex-wrap gap-2 text-sm">
                    {row.targets.length === 0 ? (
                      <li className="text-slate-600">Not on any buyer or supplier</li>
                    ) : (
                      row.targets.map((target) => (
                        <li key={`${target.kind}-${target.id}-${target.person ?? ""}`}>
                          <Link
                            href={`/admin/${target.kind === "buyer" ? "buyers" : "suppliers"}/${target.id}`}
                            className="font-semibold text-navy underline underline-offset-4"
                          >
                            {target.kind === "buyer" ? "Buyer" : "Supplier"}: {target.company}
                          </Link>
                          {target.person ? <span className="text-slate-600"> ({target.person})</span> : null}
                          {target.alreadyBounced ? <span className="ml-1 font-semibold text-red-800">· marked bounced</span> : null}
                        </li>
                      ))
                    )}
                  </ul>
                  {items.length > 0 ? (
                    <div className="mt-3">
                      <MarkBouncedButton items={items} label="Mark as bounced" doneLabel="Marked as bounced." action={markBounced} />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}
