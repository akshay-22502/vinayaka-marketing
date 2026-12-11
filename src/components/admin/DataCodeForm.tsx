"use client";

import { useActionState, useEffect, useState } from "react";
import { sendDataCodeAction, verifyDataCodeAction, type DataCodeState } from "@/app/admin/(protected)/data-code/actions";
import type { DataPurpose } from "@/lib/admin/data-code-paths";

type Props = {
  /** The list or export address to open once the code is right. */
  next: string;
  purpose: DataPurpose;
  /** "buyers list" or "buyers list as Excel", for the button. */
  what: string;
  /** This session already has a live unlock, so it can go straight on. */
  alreadyUnlocked: boolean;
};

/** "Email me a code", the code field, and then the list or the download. */
export function DataCodeForm({ next, purpose, what, alreadyUnlocked }: Props) {
  const [sent, sendAction, sending] = useActionState<DataCodeState, FormData>(sendDataCodeAction, null);
  const [checked, verifyAction, verifying] = useActionState<DataCodeState, FormData>(verifyDataCodeAction, null);
  // Only the message of the form used last is shown, so a new code clears an old "wrong code".
  const [last, setLast] = useState<"send" | "verify" | null>(null);
  const latest = last === "send" ? sent : last === "verify" ? checked : null;
  const unlocked = alreadyUnlocked || checked?.unlocked === true;
  const codeSent = sent?.sent === true || checked?.sent === true;
  const goLabel = purpose === "export" ? `Download the ${what}` : `Open the ${what}`;

  // Go on as soon as the code is right. A download comes as an attachment, so the page stays;
  // the button below is there if the phone did not start it.
  useEffect(() => {
    if (checked?.unlocked) window.location.assign(next);
  }, [checked, next]);

  if (unlocked) {
    return (
      <div className="space-y-4">
        <p role="status" className="rounded-md border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {checked?.unlocked ? (purpose === "export" ? "Code accepted. Your download is starting." : "Code accepted. Opening the list…") : "This is already open in this browser."}
        </p>
        <a href={next} className="btn btn-primary w-full">
          {goLabel}
        </a>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {latest?.error ? (
        <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          {latest.error}
        </p>
      ) : latest?.notice ? (
        <p role="status" className="rounded-md border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {latest.notice}
        </p>
      ) : null}

      {codeSent ? (
        <form action={verifyAction} onSubmit={() => setLast("verify")} className="space-y-5">
          <input type="hidden" name="next" value={next} />
          <div>
            <label htmlFor="code" className="block text-sm font-semibold text-slate-800">
              Code
            </label>
            <input
              id="code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]*"
              maxLength={7}
              required
              autoFocus
              className="mt-1.5 block min-h-12 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-center font-mono text-2xl tracking-[0.4em] text-slate-900 shadow-sm"
            />
          </div>
          <button type="submit" disabled={verifying} className="btn btn-primary w-full disabled:cursor-wait disabled:opacity-70">
            {verifying ? "Checking…" : purpose === "export" ? "Check code and download" : "Check code and open"}
          </button>
        </form>
      ) : null}

      <form action={sendAction} onSubmit={() => setLast("send")}>
        <input type="hidden" name="next" value={next} />
        <button
          type="submit"
          disabled={sending}
          className={`btn ${codeSent ? "btn-secondary" : "btn-primary"} w-full disabled:cursor-wait disabled:opacity-70`}
        >
          {sending ? "Sending…" : codeSent ? "Email me a new code" : "Email me a code"}
        </button>
      </form>
    </div>
  );
}
