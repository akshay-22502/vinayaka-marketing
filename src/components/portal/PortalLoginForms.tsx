"use client";

import { useActionState, useState } from "react";
import { requestPortalCode, resendPortalCode, verifyPortalCode, type PortalFormState } from "@/app/portal/actions";
import { requestSupplierCode, resendSupplierCode, verifySupplierCode } from "@/app/supplier/actions";

/** Which portal the forms sign in to: the buyer portal (/portal) or the supplier portal (/supplier). */
export type PortalKind = "buyer" | "supplier";

const ACTIONS = {
  buyer: { request: requestPortalCode, resend: resendPortalCode, verify: verifyPortalCode },
  supplier: { request: requestSupplierCode, resend: resendSupplierCode, verify: verifySupplierCode },
} as const;

function Message({ error, notice }: { error?: string; notice?: string }) {
  if (error) {
    return (
      <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
        {error}
      </p>
    );
  }
  if (notice) {
    return (
      <p role="status" className="rounded-md border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
        {notice}
      </p>
    );
  }
  return null;
}

/** Step 1: the email address. */
export function PortalEmailForm({
  defaultEmail,
  initialError,
  initialNotice,
  kind = "buyer",
}: {
  defaultEmail?: string;
  initialError?: string;
  initialNotice?: string;
  kind?: PortalKind;
}) {
  const [state, action, pending] = useActionState<PortalFormState, FormData>(ACTIONS[kind].request, null);
  return (
    <form action={action} className="space-y-5">
      <Message error={state ? state.error : initialError} notice={state ? state.notice : initialNotice} />
      <div>
        <label htmlFor="email" className="block text-sm font-semibold text-slate-800">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          required
          maxLength={254}
          defaultValue={defaultEmail}
          className="mt-1.5 block min-h-12 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 shadow-sm"
        />
      </div>
      <button type="submit" disabled={pending} className="btn btn-primary w-full disabled:cursor-wait disabled:opacity-70">
        {pending ? "Sending…" : "Email me a sign-in code"}
      </button>
    </form>
  );
}

/** Step 2: the 6-digit code, and a button that emails a new one. */
export function PortalCodeForm({ initialNotice, kind = "buyer" }: { initialNotice?: string; kind?: PortalKind }) {
  const [state, verifyAction, verifying] = useActionState<PortalFormState, FormData>(ACTIONS[kind].verify, null);
  const [resent, resendAction, resending] = useActionState<PortalFormState, FormData>(ACTIONS[kind].resend, null);
  const [last, setLast] = useState<"verify" | "resend" | null>(null);
  const latest = last === "verify" ? state : last === "resend" ? resent : null;

  return (
    <div className="space-y-5">
      <Message error={latest?.error} notice={latest ? latest.notice : initialNotice} />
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
