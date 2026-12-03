import Link from "next/link";
import { PaperClip, shortDate } from "@/components/admin/inbox/InboxParts";
import { inboxReady, messagesWith, type MessageSummary } from "@/lib/email/imap";
import { extractAddresses } from "@/lib/email/inbox";

/**
 * The latest emails between info@ and a buyer's or supplier's addresses (Inbox and Sent), read
 * live from the mailbox. Rendered inside Suspense, so a slow mail server never holds up the page.
 */
export async function ContactEmails({ email }: { email: string }) {
  const addresses = extractAddresses(email);
  if (!addresses.length) return <p className="mt-3 text-slate-600">No email address on file.</p>;
  if (!inboxReady()) return <p className="mt-3 text-slate-600">The inbox is not set up yet (SMTP_PASSWORD on Vercel).</p>;

  let messages: MessageSummary[];
  try {
    messages = await messagesWith(addresses, 15);
  } catch (error) {
    console.error("Could not load emails for a contact", error);
    return <p className="mt-3 text-slate-600">Could not open the mailbox right now. Reload the page to try again.</p>;
  }
  if (!messages.length) return <p className="mt-3 text-slate-600">No emails with {addresses.join(", ")} in Inbox or Sent.</p>;

  return (
    <ul className="mt-3 divide-y divide-slate-200 border-y border-slate-200">
      {messages.map((entry) => {
        const incoming = entry.folder !== "sent";
        const unread = incoming && !entry.seen;
        return (
          <li key={`${entry.folder}-${entry.uid}`}>
            <Link href={`/admin/inbox/${entry.folder}/${entry.uid}`} className="block py-3 hover:bg-slate-50">
              <span className="flex items-baseline justify-between gap-3">
                <span className={`min-w-0 truncate ${unread ? "font-bold text-slate-950" : "font-medium text-slate-800"}`}>
                  <span className={`mr-2 inline-block rounded px-1.5 text-xs font-semibold ${incoming ? "bg-orange-wash text-orange-dark" : "bg-slate-200 text-slate-700"}`}>
                    {incoming ? "From them" : "From us"}
                  </span>
                  {entry.subject}
                  {unread ? <span className="sr-only"> (unread)</span> : null}
                </span>
                <span className="flex shrink-0 items-center gap-1 text-sm tabular-nums text-slate-600">
                  {entry.hasAttachments ? <PaperClip className="size-3.5" /> : null}
                  {shortDate(entry.date)}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function ContactEmailsLoading() {
  return <p className="mt-3 text-slate-600" aria-live="polite">Loading emails…</p>;
}
