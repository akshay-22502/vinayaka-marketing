"use client";

import { useActionState, useState } from "react";
import { resendLoginCode, verifyLoginCode, type CodeState } from "@/app/admin/actions";

/** The 6-digit code field, and a button that emails a new code. */
export function LoginCodeForm({ initialError }: { initialError?: string }) {
  const [state, verifyAction, verifying] = useActionState<CodeState, FormData>(verifyLoginCode, null);
  const [resent, resendAction, resending] = useActionState<CodeState, FormData>(resendLoginCode, null);
  // Only the message of the form used last is shown, so a new code clears an old "wrong code".
  const [last, setLast] = useState<"verify" | "resend" | null>(null);
  const latest = last === "verify" ? state : last === "resend" ? resent : null;
  const error = latest ? latest.error : initialError;
  const notice = latest?.notice;

  return (
    <div className="space-y-5">
      {error ? (
        <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          {error}
        </p>
      ) : notice ? (
        <p role="status" className="rounded-md border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {notice}
        </p>
      ) : null}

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
          {verifying ? "Checking…" : "Sign in"}
        </button>
      </form>

      <form action={resendAction} onSubmit={() => setLast("resend")}>
        <button type="submit" disabled={resending} className="btn btn-secondary w-full disabled:cursor-wait disabled:opacity-70">
          {resending ? "Sending…" : "Email me a new code"}
        </button>
      </form>
    </div>
  );
}
