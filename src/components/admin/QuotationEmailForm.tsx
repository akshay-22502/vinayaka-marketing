"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { EmailAttachmentPicker } from "@/components/admin/EmailAttachmentPicker";
import { FORM_ERROR, type ActionResult } from "@/lib/admin/action-result";
import type { EmailAttachmentRef, QuotationOption } from "@/lib/email/attachments";

type Props = {
  quotationId: string;
  from: string;
  initialTo: string;
  /** Addresses offered while typing To (the quotation's, the buyer's and their people's). */
  suggestions: string[];
  initialSubject: string;
  initialBody: string;
  quotations: QuotationOption[];
  initialAttachments: EmailAttachmentRef[];
  action: (quotationId: string, to: string, cc: string, subject: string, body: string, attachments: EmailAttachmentRef[]) => Promise<ActionResult>;
};

const field = "mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-base";

/** Email a quotation to any address: to, copy, subject, message, attachments, then confirm and send. */
export function QuotationEmailForm({ quotationId, from, initialTo, suggestions, initialSubject, initialBody, quotations, initialAttachments, action }: Props) {
  const [to, setTo] = useState(initialTo);
  const [cc, setCc] = useState("");
  const [subject, setSubject] = useState(initialSubject);
  const [body, setBody] = useState(initialBody);
  const [attachments, setAttachments] = useState<EmailAttachmentRef[]>(initialAttachments);
  const [uploading, setUploading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const locked = pending || confirming;

  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
  }, [confirming]);
  useEffect(() => {
    if (errors[FORM_ERROR]) errorRef.current?.focus();
  }, [errors]);

  function askToSend() {
    const missing: Record<string, string> = {};
    if (!to.trim()) missing.to = "Enter the address to send it to.";
    if (!subject.trim()) missing.subject = "Write a subject.";
    if (!body.trim()) missing.body = "Write your message.";
    if (!attachments.length) missing.attachments = "Attach the quotation (or another file) before sending.";
    setErrors(missing);
    if (!Object.keys(missing).length) setConfirming(true);
  }

  function send() {
    startTransition(async () => {
      const outcome = await action(quotationId, to, cc, subject, body, attachments);
      if (outcome.ok) {
        router.push(`/admin/quotations/${quotationId}?emailed=1`);
        return;
      }
      setErrors(Object.keys(outcome.errors).length ? outcome.errors : { [FORM_ERROR]: "Could not send. Please try again." });
      setConfirming(false);
    });
  }

  const input = (id: string, label: string, value: string, set: (next: string) => void, extra: { type?: string; hint?: string; maxLength?: number; list?: string } = {}) => (
    <div>
      <label htmlFor={id} className="block font-semibold text-slate-900">
        {label}
      </label>
      <input
        id={id}
        type={extra.type ?? "text"}
        value={value}
        onChange={(event) => set(event.target.value)}
        disabled={locked}
        maxLength={extra.maxLength}
        list={extra.list}
        autoComplete="off"
        aria-invalid={errors[id] ? true : undefined}
        aria-describedby={errors[id] ? `${id}-error` : extra.hint ? `${id}-hint` : undefined}
        className={field}
      />
      {errors[id] ? (
        <p id={`${id}-error`} className="mt-1 text-sm font-medium text-red-700">
          {errors[id]}
        </p>
      ) : extra.hint ? (
        <p id={`${id}-hint`} className="mt-1 text-sm text-slate-600">
          {extra.hint}
        </p>
      ) : null}
    </div>
  );

  const count = attachments.length;

  return (
    <div className="space-y-4">
      {errors[FORM_ERROR] ? (
        <p ref={errorRef} tabIndex={-1} role="alert" className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800 [overflow-wrap:anywhere]">
          {errors[FORM_ERROR]}
        </p>
      ) : null}
      {input("to", "To", to, setTo, { type: "email", maxLength: 254, list: suggestions.length ? "to-suggestions" : undefined })}
      {suggestions.length ? (
        <datalist id="to-suggestions">
          {suggestions.map((address) => (
            <option key={address} value={address} />
          ))}
        </datalist>
      ) : null}
      {input("cc", "Copy to (optional)", cc, setCc, { hint: "Separate several addresses with commas." })}
      {input("subject", "Subject", subject, setSubject, { maxLength: 200 })}
      <div>
        <label htmlFor="body" className="block font-semibold text-slate-900">
          Message
        </label>
        <textarea
          id="body"
          rows={9}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          disabled={locked}
          aria-invalid={errors.body ? true : undefined}
          aria-describedby={errors.body ? "body-error" : "body-hint"}
          className={field}
        />
        {errors.body ? (
          <p id="body-error" className="mt-1 text-sm font-medium text-red-700">
            {errors.body}
          </p>
        ) : (
          <p id="body-hint" className="mt-1 text-sm text-slate-600">
            Sent from {from}. A copy goes into Inbox &gt; Sent.
          </p>
        )}
      </div>

      <EmailAttachmentPicker value={attachments} onChange={setAttachments} quotations={quotations} disabled={locked} onUploadingChange={setUploading} />
      {errors.attachments ? (
        <p role="alert" className="text-sm font-medium text-red-700 [overflow-wrap:anywhere]">
          {errors.attachments}
        </p>
      ) : null}

      {confirming ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4">
          <p className="font-semibold text-slate-900 [overflow-wrap:anywhere]">
            Send this email with {count === 1 ? "1 attachment" : `${count} attachments`} to {to.trim()}
            {cc.trim() ? ` (copy to ${cc.trim()})` : ""} now? Sent emails cannot be called back.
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
          {uploading ? "Uploading…" : "Send email"}
        </button>
      )}
    </div>
  );
}
