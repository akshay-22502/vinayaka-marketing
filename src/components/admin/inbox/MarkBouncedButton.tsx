"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FORM_ERROR, type ActionResult } from "@/lib/admin/action-result";

export type BounceItem = { buyerId: string; address: string; reason: string };

type Props = {
  items: BounceItem[];
  label: string;
  doneLabel: string;
  primary?: boolean;
  action: (items: BounceItem[]) => Promise<ActionResult>;
};

/** Marks one buyer (or all of them) as bounced in the Email log, then refreshes the list. */
export function MarkBouncedButton({ items, label, doneLabel, primary = false, action }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  if (done) {
    return (
      <p role="status" className="text-sm font-semibold text-green-800">
        {doneLabel}
      </p>
    );
  }

  return (
    <div className="space-y-1">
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
            const outcome = await action(items);
            if (outcome.ok) {
              setDone(true);
              router.refresh();
            } else setError(outcome.errors[FORM_ERROR] ?? "Could not save. Please try again.");
          })
        }
        className={`btn ${primary ? "btn-primary" : "btn-secondary"} disabled:cursor-wait disabled:opacity-70`}
      >
        {pending ? "Saving…" : label}
      </button>
    </div>
  );
}
