import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BuyerStatusBadge } from "@/components/admin/BuyerStatusBadge";
import { EmailBody } from "@/components/admin/inbox/EmailBody";
import { InboxMessageActions } from "@/components/admin/inbox/InboxMessageActions";
import { ContactChip, PaperClip } from "@/components/admin/inbox/InboxParts";
import { loadAttachQuotation, loadQuotationOptions } from "@/lib/admin/quotation-options";
import { InboxReplyForm } from "@/components/admin/inbox/InboxReplyForm";
import { MarkRepliedButton } from "@/components/admin/inbox/MarkRepliedButton";
import { requireAdmin } from "@/lib/admin/require-admin";
import { mayOpen } from "@/lib/email/inbox-access";
import { loadContactIndex } from "@/lib/email/contacts";
import { INBOX_NOT_CONFIGURED_MESSAGE, INBOX_UNREACHABLE_MESSAGE, inboxReady, readMessage, type Address, type FullMessage } from "@/lib/email/imap";
import {
  FOLDER_LABELS,
  INBOX_FOLDERS,
  formatBytes,
  hasRemoteImages,
  matchContacts,
  parseUid,
  replySubject,
  textAsHtml,
  type ContactIndex,
  type InboxFolder,
  type LinkedContact,
} from "@/lib/email/inbox";
import { formatDateTimeIst } from "@/lib/format";
import { markBuyerReplied, sendInboxReply, setInboxSeen, trashInboxMessage } from "../../actions";

export const metadata: Metadata = { title: "Email" };
export const dynamic = "force-dynamic";
export const maxDuration = 30;

type Props = {
  params: Promise<{ folder: string; uid: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function label(address: Address): string {
  return address.name ? `${address.name} <${address.address}>` : address.address;
}

/** Buyers still waiting for a first answer: a reply from them should take them out of the follow-ups. */
const WAITING_STATUSES = new Set(["not_contacted", "contacted"]);

/** One email from the info@ mailbox: who it is from, the buyer or supplier, the email, and a reply box. */
export default async function InboxMessagePage({ params, searchParams }: Props) {
  const { supabase, access } = await requireAdmin("inbox", "view");
  const { folder: folderParam, uid: uidParam } = await params;
  const { attach } = await searchParams;
  if (!(INBOX_FOLDERS as readonly string[]).includes(folderParam)) notFound();
  const folder = folderParam as InboxFolder;
  const uid = parseUid(uidParam);
  if (!uid) notFound();
  const back = folder === "inbox" ? "/admin/inbox" : `/admin/inbox?folder=${folder}`;

  const backLink = (
    <Link href={back} className="text-sm font-semibold text-navy underline underline-offset-4">
      Back to {FOLDER_LABELS[folder]}
    </Link>
  );

  if (!inboxReady()) {
    return (
      <>
        {backLink}
        <p role="alert" className="mt-4 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
          {INBOX_NOT_CONFIGURED_MESSAGE}
        </p>
      </>
    );
  }

  let message: FullMessage | null = null;
  let contacts: ContactIndex | null = null;
  let failed = false;
  try {
    [message, contacts] = await Promise.all([readMessage(folder, uid), loadContactIndex(supabase)]);
  } catch (error) {
    console.error("Could not open the email", error);
    failed = true;
  }
  if (failed || !contacts) {
    return (
      <>
        {backLink}
        <p role="alert" className="mt-4 rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          {INBOX_UNREACHABLE_MESSAGE}
        </p>
      </>
    );
  }
  if (!message) notFound();
  // Someone limited to some countries cannot open emails with other countries' contacts.
  if (!mayOpen(access, folder, message, contacts)) notFound();

  // The other side of the conversation: the sender, or for our own sent emails the recipients.
  const others = folder === "sent" ? [...message.to, ...message.cc] : message.from ? [message.from] : [];
  const linked: LinkedContact[] = [];
  for (const other of others) {
    for (const contact of matchContacts(other.address, contacts)) {
      if (!linked.some((entry) => entry.kind === contact.kind && entry.id === contact.id)) linked.push(contact);
    }
  }
  const waitingBuyers = folder === "sent" ? [] : linked.filter((contact) => contact.kind === "buyer" && WAITING_STATUSES.has(contact.status ?? ""));
  const replyTo = folder === "sent" ? message.to[0]?.address : (message.replyTo ?? message.from)?.address;
  const body = message.html ?? (message.text ? textAsHtml(message.text) : "");
  const [quotations, attachQuotation] = replyTo
    ? await Promise.all([
        loadQuotationOptions(supabase, { buyerIds: linked.filter((contact) => contact.kind === "buyer").map((contact) => contact.id) }),
        loadAttachQuotation(supabase, Array.isArray(attach) ? attach[0] : attach),
      ])
    : [[], null];

  return (
    <>
      {backLink}
      <h1 className="mt-3 break-words text-xl font-bold tracking-tight text-navy sm:text-2xl">{message.subject}</h1>

      <dl className="mt-3 space-y-0.5 text-sm text-slate-800 [overflow-wrap:anywhere]">
        <div>
          <dt className="inline font-semibold">From: </dt>
          <dd className="inline">{message.from ? label(message.from) : "(unknown)"}</dd>
        </div>
        <div>
          <dt className="inline font-semibold">To: </dt>
          <dd className="inline">{message.to.map(label).join(", ") || "(none)"}</dd>
        </div>
        {message.cc.length ? (
          <div>
            <dt className="inline font-semibold">Cc: </dt>
            <dd className="inline">{message.cc.map(label).join(", ")}</dd>
          </div>
        ) : null}
        {message.date ? (
          <div>
            <dt className="inline font-semibold">Date: </dt>
            <dd className="inline">{formatDateTimeIst(message.date)}</dd>
          </div>
        ) : null}
      </dl>

      {linked.length ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {linked.map((contact) => (
            <span key={`${contact.kind}-${contact.id}`} className="inline-flex items-center gap-1.5">
              <ContactChip contact={contact} />
              {contact.kind === "buyer" && contact.status ? <BuyerStatusBadge status={contact.status} /> : null}
              {contact.match === "domain" ? <span className="text-xs text-slate-600">(same company domain)</span> : null}
            </span>
          ))}
        </div>
      ) : others.length ? (
        <p className="mt-3 text-sm text-slate-600">Not a buyer or supplier in the admin yet.</p>
      ) : null}

      {waitingBuyers.map((buyer) => (
        <div key={buyer.id} className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4">
          <p className="text-sm text-slate-900">
            <span className="font-semibold">{buyer.name}</span> wrote back. Move them to In discussion so the follow-up emails stop.
          </p>
          <div className="mt-3">
            <MarkRepliedButton buyerId={buyer.id} company={buyer.name} folder={folder} uid={uid} action={markBuyerReplied} />
          </div>
        </div>
      ))}

      <div className="mt-5">
        <InboxMessageActions folder={folder} uid={uid} markUnread={setInboxSeen} trash={trashInboxMessage} />
      </div>

      {message.attachments.length ? (
        <section aria-labelledby="attachments-heading" className="mt-6">
          <h2 id="attachments-heading" className="flex items-center gap-1.5 text-base font-semibold text-navy">
            <PaperClip /> Attachments
          </h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {message.attachments.map((attachment) => (
              <li key={attachment.index}>
                <a
                  href={`/admin/inbox/${folder}/${uid}/attachments/${attachment.index}`}
                  className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm hover:bg-slate-50"
                >
                  <span className="truncate font-semibold text-navy">{attachment.filename}</span>
                  <span className="shrink-0 text-slate-600">{formatBytes(attachment.size)}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-label="Email" className="mt-6">
        {message.tooLarge ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-700">
            This email is too large to open here. Open it in Hostinger webmail.
          </p>
        ) : body ? (
          <EmailBody html={body} remoteImages={hasRemoteImages(body)} title={`Email: ${message.subject}`} />
        ) : (
          <p className="text-slate-600">(This email has no text.)</p>
        )}
      </section>

      <section id="reply" aria-labelledby="reply-heading" className="mt-10 max-w-2xl scroll-mt-6">
        <h2 id="reply-heading" className="text-lg font-semibold text-navy">
          Reply
        </h2>
        <div className="mt-3">
          {replyTo ? (
            <InboxReplyForm folder={folder} uid={uid} to={replyTo} subject={replySubject(message.subject)} quotations={attachQuotation && !quotations.some((entry) => entry.id === attachQuotation.id) ? [attachQuotation, ...quotations] : quotations}
              initialAttachments={attachQuotation ? [{ kind: "quotation", id: attachQuotation.id, name: attachQuotation.label }] : []}
              action={sendInboxReply}
            />
          ) : (
            <p className="text-slate-600">This email has no address to reply to.</p>
          )}
        </div>
      </section>
    </>
  );
}
