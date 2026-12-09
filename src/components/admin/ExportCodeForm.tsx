"use client";

import { useActionState, useEffect, useState } from "react";
import { sendExportCodeAction, verifyExportCodeAction, type ExportCodeState } from "@/app/admin/(protected)/export-code/actions";

type Props = {
  /** The export address to download once the code is right. */
  next: string;
  /** "buyers list as Excel", for the download button. */
  what: string;
  /** This session typed a code in the last few minutes, so the download can start straight away. */
  alreadyUnlocked: boolean;
};

/** "Email me a code", the code field, and then the download itself. */
export function ExportCodeForm({ next, what, alreadyUnlocked }: Props) {
  const [sent, sendAction, sending] = useActionState<ExportCodeState, FormData>(sendExportCodeAction, null);
  const [checked, verifyAction, verifying] = useActionState<ExportCodeState, FormData>(verifyExportCodeAction, null);
  // Only the message of the form used last is shown, so a new code clears an old "wrong code".
  const [last, setLast] = useState<"send" | "verify" | null>(null);
  const latest = last === "send" ? sent : last === "verify" ? checked : null;
  const unlocked = alreadyUnlocked || checked?.unlocked === true;
  const codeSent = sent?.sent === true || checked?.sent === true;

  // Start the download as soon as the code is right. The file comes as an attachment, so the
  // page stays; the button below is there if the phone did not start it.
  useEffect(() => {
    if (checked?.unlocked) window.location.assign(next);
  }, [checked, next]);

  if (unlocked) {
    return (
      <div className="space-y-4">
        <p role="status" className="rounded-md border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {checked?.unlocked ? "Code accepted. Your download is starting." : "Downloads are open in this browser for a few more minutes."}
        </p>
        <a href={next} className="btn btn-primary w-full">
          Download the {what}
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
            {verifying ? "Checking…" : "Check code and download"}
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
