"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { FORM_ERROR, type ActionResult } from "@/lib/admin/action-result";

type Props = {
  folder: string;
  uid: number;
  to: string;
  subject: string;
  action: (folder: string, uid: number, body: string) => Promise<ActionResult>;
};

/** The reply box under an email. Sends from info@ with the original quoted below. */
export function InboxReplyForm({ folder, uid, to, subject, action }: Props) {
  const [body, setBody] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sent, setSent] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const statusRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (sent || errors[FORM_ERROR]) statusRef.current?.focus();
  }, [sent, errors]);

  if (sent) {
    return (
      <p ref={statusRef} tabIndex={-1} role="status" className="rounded-md border border-green-300 bg-green-50 px-4 py-3 font-medium text-green-900 [overflow-wrap:anywhere]">
        Reply sent to {to}. A copy is in Sent.{" "}
        <button type="button" onClick={() => { setSent(false); setBody(""); }} className="font-semibold underline underline-offset-4">
          Write another
        </button>
      </p>
    );
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          const outcome = await action(folder, uid, body);
          if (outcome.ok) {
            setErrors({});
            setSent(true);
            router.refresh();
          } else {
            setErrors(outcome.errors);
          }
        });
      }}
      className="space-y-3"
    >
      {errors[FORM_ERROR] ? (
        <p ref={statusRef} tabIndex={-1} role="alert" className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          {errors[FORM_ERROR]}
        </p>
      ) : null}
      <p className="text-sm text-slate-700 [overflow-wrap:anywhere]">
        <span className="font-semibold">To:</span> {to}
        <br />
        <span className="font-semibold">Subject:</span> {subject}
      </p>
      <div>
        <label htmlFor="reply-body" className="block font-semibold text-slate-900">
          Your reply
        </label>
        <textarea
          id="reply-body"
          name="body"
          rows={8}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          aria-invalid={errors.body ? true : undefined}
          aria-describedby={errors.body ? "reply-body-error" : "reply-body-hint"}
          className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-base"
        />
        {errors.body ? (
          <p id="reply-body-error" className="mt-1 text-sm font-medium text-red-700">
            {errors.body}
          </p>
        ) : (
          <p id="reply-body-hint" className="mt-1 text-sm text-slate-600">
            Sent from info@terratechbharat.com. Their email is quoted below your reply.
          </p>
        )}
      </div>
      <button type="submit" disabled={pending} className="btn btn-primary disabled:cursor-wait disabled:opacity-70">
        {pending ? "Sending…" : "Send reply"}
      </button>
    </form>
  );
}
