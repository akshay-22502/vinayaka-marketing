"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { FORM_ERROR } from "@/lib/admin/action-result";
import type { SendResult } from "@/app/admin/(protected)/campaigns/actions";

type Props = {
  /** What the recipients are called: "buyer" (default) or "supplier". */
  noun?: "buyer" | "supplier";
  campaignId: string;
  templateId: string;
  count: number;
  from: string;
  action: (campaignId: string, templateId: string) => Promise<SendResult>;
};

/**
 * The last step of sending: "Send to N buyers" asks once more, and only "Yes, send now" sends.
 * Focus starts on Cancel so a stray Enter sends nothing. Afterwards it opens the campaign page,
 * which says how many went out.
 */
export function SendCampaignConfirm({ campaignId, templateId, count, from, action, noun = "buyer" }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<SendResult | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const resultRef = useRef<HTMLParagraphElement>(null);
  const buyers = count === 1 ? `1 ${noun}` : `${count} ${noun}s`;

  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
  }, [confirming]);
  useEffect(() => {
    if (result) resultRef.current?.focus();
  }, [result]);

  return (
    <div className="space-y-3">
      {result && !result.ok ? (
        <p ref={resultRef} tabIndex={-1} role="alert" className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          {result.errors[FORM_ERROR] ?? "Could not send. Please try again."}
        </p>
      ) : null}
      {confirming ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4">
          <p className="font-semibold text-slate-900">
            Send this email to {buyers} now, from {from}? Sent emails cannot be called back.
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const outcome = await action(campaignId, templateId);
                  if (outcome.ok) {
                    // The campaign page says how many went out (this page has nobody left to send to).
                    router.push(`/admin/campaigns/${campaignId}?sent=${outcome.sent}&failed=${outcome.failed}&skipped=${outcome.skipped}`);
                    return;
                  }
                  setResult(outcome);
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
          Send to {buyers}
        </button>
      )}
    </div>
  );
}
