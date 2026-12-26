"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { EmailAttachmentPicker } from "@/components/admin/EmailAttachmentPicker";
import { FORM_ERROR, type ActionResult } from "@/lib/admin/action-result";
import type { EmailAttachmentRef, QuotationOption } from "@/lib/email/attachments";

type Common = {
  buyerId: string;
  /** "company" or a person's id. */
  recipientKey: string;
  to: string;
  /** Others at the company who get a copy (CC): their keys ("company" or person id) and addresses. */
  cc?: { key: string; email: string }[];
  from: string;
  quotations: QuotationOption[];
  initialAttachments?: EmailAttachmentRef[];
};

type Props = Common &
  (
    | {
        mode: "template";
        templateId: string;
        action: (buyerId: string, templateId: string, recipientKey: string, attachments: EmailAttachmentRef[], ccKeys: string[]) => Promise<ActionResult>;
      }
    | {
        mode: "own";
        initialSubject?: string;
        initialBody?: string;
        action: (buyerId: string, recipientKey: string, subject: string, body: string, attachments: EmailAttachmentRef[], ccKeys: string[]) => Promise<ActionResult>;
      }
  );

const field = "mt-1 block w-full rounded-md border border-rule-strong px-3 py-2 text-base";

/**
 * The last step of emailing a buyer: (for their own email) subject and message, attachments, then
 * "Send to <address>", which asks once more. Focus starts on Cancel so a stray Enter sends nothing.
 * Afterwards it goes back to the buyer's page, which shows the new note.
 */
export function BuyerEmailSender(props: Props) {
  const { buyerId, recipientKey, to, cc = [], from, quotations, initialAttachments = [] } = props;
  const ccKeys = cc.map((entry) => entry.key);
  const [subject, setSubject] = useState(props.mode === "own" ? (props.initialSubject ?? "") : "");
  const [body, setBody] = useState(props.mode === "own" ? (props.initialBody ?? "") : "");
  const [attachments, setAttachments] = useState<EmailAttachmentRef[]>(initialAttachments);
  const [uploading, setUploading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
  }, [confirming]);
  useEffect(() => {
    if (errors[FORM_ERROR]) errorRef.current?.focus();
  }, [errors]);

  function askToSend() {
    if (props.mode === "own") {
      const missing: Record<string, string> = {};
      if (!subject.trim()) missing.subject = "Write a subject.";
      if (!body.trim()) missing.body = "Write your message.";
      if (Object.keys(missing).length) {
        setErrors(missing);
        return;
      }
    }
    setErrors({});
    setConfirming(true);
  }

  function send() {
    startTransition(async () => {
      const outcome =
        props.mode === "own"
          ? await props.action(buyerId, recipientKey, subject, body, attachments, ccKeys)
          : await props.action(buyerId, props.templateId, recipientKey, attachments, ccKeys);
      if (outcome.ok) {
        router.push(`/admin/buyers/${buyerId}?emailed=1`);
        return;
      }
      setErrors(Object.keys(outcome.errors).length ? outcome.errors : { [FORM_ERROR]: "Could not send. Please try again." });
      setConfirming(false);
    });
  }

  const count = attachments.length;
  const copies = cc.length ? `, with a copy (CC) to ${cc.map((entry) => entry.email).join(", ")}` : "";
  const withFiles = count ? ` with ${count === 1 ? "1 attachment" : `${count} attachments`}` : "";

  return (
    <div className="space-y-4">
      {errors[FORM_ERROR] ? (
        <p ref={errorRef} tabIndex={-1} role="alert" className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800 [overflow-wrap:anywhere]">
          {errors[FORM_ERROR]}
        </p>
      ) : null}

      {props.mode === "own" ? (
        <>
          <div>
            <label htmlFor="own-subject" className="block font-semibold text-ink">
              Subject
            </label>
            <input
              id="own-subject"
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              disabled={pending || confirming}
              maxLength={200}
              aria-invalid={errors.subject ? true : undefined}
              aria-describedby={errors.subject ? "own-subject-error" : undefined}
              className={field}
            />
            {errors.subject ? (
              <p id="own-subject-error" className="mt-1 text-sm font-medium text-red-700">
                {errors.subject}
              </p>
            ) : null}
          </div>
          <div>
            <label htmlFor="own-body" className="block font-semibold text-ink">
              Message
            </label>
            <textarea
              id="own-body"
              rows={10}
              value={body}
              onChange={(event) => setBody(event.target.value)}
              disabled={pending || confirming}
              aria-invalid={errors.body ? true : undefined}
              aria-describedby={errors.body ? "own-body-error" : "own-body-hint"}
              className={field}
            />
            {errors.body ? (
              <p id="own-body-error" className="mt-1 text-sm font-medium text-red-700">
                {errors.body}
              </p>
            ) : (
              <p id="own-body-hint" className="mt-1 text-sm text-mute">
                Sent as you wrote it, from info@terratechbharat.com. A copy goes into Inbox &gt; Sent.
              </p>
            )}
          </div>
        </>
      ) : null}

      <EmailAttachmentPicker
        value={attachments}
        onChange={setAttachments}
        quotations={quotations}
        disabled={pending || confirming}
        onUploadingChange={setUploading}
      />
      {errors.attachments ? (
        <p role="alert" className="text-sm font-medium text-red-700 [overflow-wrap:anywhere]">
          {errors.attachments}
        </p>
      ) : null}

      {confirming ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4">
          <p className="font-semibold text-ink [overflow-wrap:anywhere]">
            Send this email{withFiles} to {to}{copies} now, from {from}? Sent emails cannot be called back.
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" disabled={pending} onClick={send} className="btn btn-primary disabled:cursor-wait disabled:opacity-70">
              {pending ? "Sending…" : "Yes, send now"}
            </button>
            <button ref={cancelRef} type="button" disabled={pending} onClick={() => setConfirming(false)} className="btn btn-secondary">
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button type="button" disabled={uploading} onClick={askToSend} className="btn btn-primary disabled:cursor-wait disabled:opacity-70">
          {uploading ? "Uploading…" : cc.length ? `Send to ${to} + ${cc.length} in CC` : `Send to ${to}`}
        </button>
      )}
    </div>
  );
}
