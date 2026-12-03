"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FORM_ERROR, type ActionResult } from "@/lib/admin/action-result";

type Props = {
  buyerId: string;
  company: string;
  folder: string;
  uid: number;
  action: (buyerId: string, folder: string, uid: number) => Promise<ActionResult>;
};

/** Moves a buyer who wrote back to In discussion, which stops the follow-up emails to them. */
export function MarkRepliedButton({ buyerId, company, folder, uid, action }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  if (done) {
    return (
      <p role="status" className="text-sm font-semibold text-green-800">
        {company} is now In discussion.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {error ? (
        <p role="alert" className="text-sm font-medium text-red-800">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const outcome = await action(buyerId, folder, uid);
            if (outcome.ok) {
              setDone(true);
              router.refresh();
            } else setError(outcome.errors[FORM_ERROR] ?? "Could not update the buyer. Please try again.");
          })
        }
        className="btn btn-primary disabled:cursor-wait disabled:opacity-70"
      >
        {pending ? "Saving…" : "They replied: move to In discussion"}
      </button>
    </div>
  );
}
