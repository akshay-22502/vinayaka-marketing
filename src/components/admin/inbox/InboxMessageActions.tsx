"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FORM_ERROR, type ActionResult } from "@/lib/admin/action-result";

type Props = {
  folder: string;
  uid: number;
  markUnread: (folder: string, uid: number, seen: boolean) => Promise<ActionResult>;
  trash: (folder: string, uid: number) => Promise<ActionResult>;
};

/** "Mark unread" (back to the list) and "Delete" (to Trash, after a second tap). */
export function InboxMessageActions({ folder, uid, markUnread, trash }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const back = folder === "inbox" ? "/admin/inbox" : `/admin/inbox?folder=${folder}`;

  const run = (work: () => Promise<ActionResult>) =>
    startTransition(async () => {
      const outcome = await work();
      if (outcome.ok) {
        router.push(back);
        router.refresh();
      } else {
        setError(outcome.errors[FORM_ERROR] ?? "Something went wrong. Please try again.");
        setConfirming(false);
      }
    });

  return (
    <div className="space-y-2">
      {error ? (
        <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
          {error}
        </p>
      ) : null}
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-300 bg-amber-50 p-3">
          <span className="text-sm font-semibold text-slate-900">Move this email to Trash?</span>
          <button type="button" disabled={pending} onClick={() => run(() => trash(folder, uid))} className="btn btn-primary">
            {pending ? "Deleting…" : "Yes, delete"}
          </button>
          <button type="button" disabled={pending} onClick={() => setConfirming(false)} className="btn btn-secondary">
            Cancel
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <a href="#reply" className="btn btn-primary">
            Reply
          </a>
          {folder !== "sent" ? (
            <button type="button" disabled={pending} onClick={() => run(() => markUnread(folder, uid, false))} className="btn btn-secondary">
              Mark unread
            </button>
          ) : null}
          <button type="button" disabled={pending} onClick={() => setConfirming(true)} className="btn btn-secondary">
            Delete
          </button>
        </div>
      )}
    </div>
  );
}
