"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FORM_ERROR, type ActionResult } from "@/lib/admin/action-result";

/**
 * "Open WhatsApp" for one contact of a WhatsApp campaign: opens WhatsApp (the app on a phone,
 * WhatsApp Web on a computer) with the message filled in, and records the contact as messaged.
 * The admin still taps Send in WhatsApp.
 */
export function WhatsAppSendButton({
  campaignId,
  memberId,
  link,
  action,
}: {
  campaignId: string;
  memberId: string;
  link: string;
  action: (campaignId: string, memberId: string) => Promise<ActionResult>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <span className="inline-flex flex-col items-end">
      <a
        href={link}
        target="_blank"
        rel="noopener noreferrer"
        aria-disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await action(campaignId, memberId);
            if (!result.ok) setError(result.errors[FORM_ERROR] ?? "Could not save. Try again.");
            else {
              setError(null);
              router.refresh();
            }
          })
        }
        className="inline-flex min-h-11 items-center gap-2 rounded-md bg-[#1f8f4e] px-4 text-sm font-semibold text-white hover:bg-[#187540]"
      >
        {pending ? "Saving…" : "Open WhatsApp"}
      </a>
      {error ? (
        <span role="alert" className="mt-1 text-xs text-red-700">
          {error}
        </span>
      ) : null}
    </span>
  );
}

/** "Undo" on a messaged contact, when WhatsApp was opened but the message was not sent. */
export function WhatsAppUndoButton({ recipientId, action }: { recipientId: string; action: (recipientId: string) => Promise<ActionResult> }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await action(recipientId);
            if (!result.ok) setError(result.errors[FORM_ERROR] ?? "Could not save. Try again.");
            else {
              setError(null);
              router.refresh();
            }
          })
        }
        className="inline-flex min-h-11 items-center rounded-md px-3 text-sm font-semibold text-navy hover:bg-slate-100 disabled:opacity-60"
      >
        {pending ? "Saving…" : "Not sent? Undo"}
      </button>
      {error ? (
        <span role="alert" className="text-xs text-red-700">
          {error}
        </span>
      ) : null}
    </span>
  );
}
