import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/admin/PageHeader";
import { ContactChip, PaperClip, shortDate } from "@/components/admin/inbox/InboxParts";
import { loadAttachQuotation } from "@/lib/admin/quotation-options";
import { seesAllCountries } from "@/lib/admin/access";
import { requireAdmin } from "@/lib/admin/require-admin";
import { mayOpen } from "@/lib/email/inbox-access";
import { loadContactIndex } from "@/lib/email/contacts";
import { INBOX_NOT_CONFIGURED_MESSAGE, INBOX_UNREACHABLE_MESSAGE, inboxReady, listFolder, type FolderPage } from "@/lib/email/imap";
import { FOLDER_LABELS, INBOX_FOLDERS, PAGE_SIZE, matchContacts, parseFolder, parsePage, type ContactIndex } from "@/lib/email/inbox";

export const metadata: Metadata = { title: "Inbox" };
export const dynamic = "force-dynamic";
export const maxDuration = 30;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

const pill = "inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold";

/** Admin > Inbox: the info@ mailbox, read live from the mail server, newest first. */
export default async function InboxPage({ searchParams }: Props) {
  const { supabase, access } = await requireAdmin("inbox", "view");
  const limited = !seesAllCountries(access);
  const query = await searchParams;
  const folder = parseFolder(first(query.folder));
  const page = parsePage(first(query.page));
  const search = (first(query.q) ?? "").trim().slice(0, 100);
  // From a quotation's "Reply to an email": the quotation is attached to the reply of the email chosen here.
  const attachQuotation = await loadAttachQuotation(supabase, first(query.attach));
  const attach = attachQuotation?.id;

  if (!inboxReady()) {
    return (
      <>
        <PageHeader title="Inbox" intro="Emails to info@terratechbharat.com." />
        <p role="alert" className="mt-6 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
          {INBOX_NOT_CONFIGURED_MESSAGE}
        </p>
      </>
    );
  }

  let result: FolderPage | null = null;
  let contacts: ContactIndex | null = null;
  try {
    [result, contacts] = await Promise.all([listFolder(folder, page, search || undefined), loadContactIndex(supabase)]);
    // A team member limited to some countries sees only emails with their buyers and suppliers.
    if (limited && result && contacts) {
      const index = contacts;
      result = { ...result, messages: result.messages.filter((entry) => mayOpen(access, folder, entry, index)) };
    }
  } catch (error) {
    console.error("Could not open the mailbox", error);
  }

  const href = (changes: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams();
    const next = { folder, page: undefined as number | undefined, q: search || undefined, ...changes };
    if (next.folder && next.folder !== "inbox") params.set("folder", String(next.folder));
    if (next.q) params.set("q", String(next.q));
    if (next.page && Number(next.page) > 1) params.set("page", String(next.page));
    if (attach) params.set("attach", attach);
    const text = params.toString();
    return text ? `/admin/inbox?${text}` : "/admin/inbox";
  };

  const pages = result && !search ? Math.max(1, Math.ceil(result.total / PAGE_SIZE)) : 1;

  return (
    <>
      <PageHeader
        title="Inbox"
        intro={
          limited
            ? "Emails with the buyers and suppliers of your countries."
            : `Emails to info@terratechbharat.com${result && folder === "inbox" ? `, ${result.unseen} unread` : ""}.`
        }
      />

      {attachQuotation ? (
        <p role="status" className="mt-4 rounded-md border border-navy/30 bg-navy/5 px-4 py-3 text-sm text-slate-900 [overflow-wrap:anywhere]">
          <span className="font-semibold">Choose the email to reply to.</span> Quotation {attachQuotation.label} will be attached to your reply.{" "}
          <Link href={`/admin/quotations/${attachQuotation.id}`} className="font-semibold text-navy underline underline-offset-4">
            Cancel
          </Link>
        </p>
      ) : null}

      <nav aria-label="Folders" className="mt-5 flex flex-wrap gap-2">
        {INBOX_FOLDERS.map((key) => (
          <Link
            key={key}
            href={href({ folder: key, q: undefined })}
            aria-current={key === folder ? "page" : undefined}
            className={`${pill} ${key === folder ? "border-navy bg-navy text-white" : "border-slate-300 bg-white text-slate-800 hover:bg-slate-100"}`}
          >
            {FOLDER_LABELS[key]}
          </Link>
        ))}
      </nav>

      <p className="mt-3 text-sm">
        <Link href="/admin/inbox/bounces" className="font-semibold text-navy underline underline-offset-4">
          Check for bounced emails
        </Link>
      </p>

      <form role="search" action="/admin/inbox" className="mt-4 flex gap-2">
        {folder !== "inbox" ? <input type="hidden" name="folder" value={folder} /> : null}
        {attach ? <input type="hidden" name="attach" value={attach} /> : null}
        <label htmlFor="inbox-search" className="sr-only">
          Search {FOLDER_LABELS[folder]}
        </label>
        <input
          id="inbox-search"
          name="q"
          type="search"
          defaultValue={search}
          placeholder="Search name, email or subject"
          className="min-h-11 min-w-0 flex-1 rounded-md border border-slate-300 px-3 text-base"
        />
        <button type="submit" className="btn btn-secondary">
          Search
        </button>
      </form>
      {search ? (
        <p className="mt-2 text-sm text-slate-700">
          {result ? `${result.messages.length} found for “${search}”. ` : ""}
          <Link href={href({ q: undefined })} className="font-semibold text-navy underline underline-offset-4">
            Clear search
          </Link>
        </p>
      ) : null}

      {!result || !contacts ? (
        <p role="alert" className="mt-6 rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          {INBOX_UNREACHABLE_MESSAGE}
        </p>
      ) : result.missing ? (
        <p className="mt-6 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-700">
          The mailbox has no {FOLDER_LABELS[folder]} folder.
        </p>
      ) : result.messages.length === 0 ? (
        <p className="mt-6 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-700">
          {search ? "No emails match." : `No emails in ${FOLDER_LABELS[folder]}.`}
        </p>
      ) : (
        <ul className="mt-5 divide-y divide-slate-200 border-y border-slate-200" data-testid="inbox-list">
          {result.messages.map((entry) => {
            const other = folder === "sent" ? entry.to[0] : entry.from;
            const who = other ? other.name || other.address : "(unknown)";
            const linked = matchContacts(other?.address, contacts);
            const unread = !entry.seen && folder !== "sent";
            return (
              <li key={entry.uid}>
                <Link href={`/admin/inbox/${folder}/${entry.uid}${attach ? `?attach=${attach}#reply` : ""}`} className="block px-1 py-3 hover:bg-slate-50 sm:px-3">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className={`min-w-0 truncate ${unread ? "font-bold text-slate-950" : "font-medium text-slate-800"}`}>
                      {unread ? <span className="mr-1.5 inline-block size-2 rounded-full bg-orange align-middle" aria-hidden="true" /> : null}
                      {folder === "sent" ? `To: ${who}` : who}
                      {unread ? <span className="sr-only"> (unread)</span> : null}
                    </span>
                    <span className="shrink-0 text-sm tabular-nums text-slate-600">{shortDate(entry.date)}</span>
                  </span>
                  <span className={`mt-0.5 flex items-center gap-1.5 ${unread ? "font-semibold text-slate-900" : "text-slate-700"}`}>
                    <span className="min-w-0 truncate">{entry.subject}</span>
                    {entry.hasAttachments ? (
                      <span className="shrink-0 text-slate-500">
                        <PaperClip />
                        <span className="sr-only">(has attachments)</span>
                      </span>
                    ) : null}
                  </span>
                  {linked.length ? (
                    <span className="mt-1.5 flex flex-wrap gap-1.5">
                      {linked.slice(0, 2).map((contact) => (
                        <ContactChip key={`${contact.kind}-${contact.id}`} contact={contact} plain />
                      ))}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {result && pages > 1 ? (
        <nav aria-label="Pages" className="mt-5 flex items-center justify-between gap-3">
          {page > 1 ? (
            <Link href={href({ page: page - 1 })} className="btn btn-secondary">
              Newer
            </Link>
          ) : (
            <span />
          )}
          <span className="text-sm text-slate-600">
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link href={href({ page: page + 1 })} className="btn btn-secondary">
              Older
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </>
  );
}
