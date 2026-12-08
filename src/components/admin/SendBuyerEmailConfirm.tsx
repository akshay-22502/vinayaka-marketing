"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { FORM_ERROR, type ActionResult } from "@/lib/admin/action-result";

type Props = {
  buyerId: string;
  templateId: string;
  /** "company" or a person's id. */
  recipientKey: string;
  to: string;
  from: string;
  action: (buyerId: string, templateId: string, recipientKey: string) => Promise<ActionResult>;
};

/**
 * "Send to <address>" asks once more, and only "Yes, send now" sends. Focus starts on Cancel so a
 * stray Enter sends nothing. Afterwards it goes back to the buyer's page, which shows the new note.
 */
export function SendBuyerEmailConfirm({ buyerId, templateId, recipientKey, to, from, action }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
  }, [confirming]);
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  return (
    <div className="space-y-3">
      {error ? (
        <p ref={errorRef} tabIndex={-1} role="alert" className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800 [overflow-wrap:anywhere]">
          {error}
        </p>
      ) : null}
      {confirming ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4">
          <p className="font-semibold text-slate-900 [overflow-wrap:anywhere]">
            Send this email to {to} now, from {from}? Sent emails cannot be called back.
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const outcome = await action(buyerId, templateId, recipientKey);
                  if (outcome.ok) {
                    router.push(`/admin/buyers/${buyerId}?emailed=1`);
                    return;
                  }
                  setError(outcome.errors[FORM_ERROR] ?? "Could not send. Please try again.");
                  setConfirming(false);
                })
              }
              className="btn btn-primary disabled:cursor-wait disabled:opacity-70"
            >
              {pending ? "Sending…" : "Yes, send now"}
            </button>
            <button ref={cancelRef} type="button" disabled={pending} onClick={() => setConfirming(false)} className="btn btn-secondary">
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirming(true)} className="btn btn-primary">
          Send to {to}
        </button>
      )}
    </div>
  );
}
