"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FORM_ERROR, type ActionResult } from "@/lib/admin/action-result";

/** "They replied" (or "Not replied") on one campaign email in a buyer's Campaign log. */
export function CampaignReplyButton({
  recipientId,
  replied,
  action,
}: {
  recipientId: string;
  replied: boolean;
  action: (recipientId: string, replied: boolean) => Promise<ActionResult>;
}) {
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
            const result = await action(recipientId, !replied);
            if (!result.ok) setError(result.errors[FORM_ERROR] ?? "Could not save. Try again.");
            else {
              setError(null);
              router.refresh();
            }
          })
        }
        className="inline-flex min-h-11 items-center rounded-md px-3 text-sm font-semibold text-navy hover:bg-slate-100 disabled:opacity-60"
      >
        {pending ? "Saving…" : replied ? "Undo replied" : "They replied"}
      </button>
      {error ? (
        <span role="alert" className="text-xs text-red-700">
          {error}
        </span>
      ) : null}
    </span>
  );
}
