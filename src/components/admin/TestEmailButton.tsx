"use client";

import { useState, useTransition } from "react";
import { FORM_ERROR, type ActionResult } from "@/lib/admin/action-result";

type Props = {
  templateId: string;
  action: (templateId: string) => Promise<ActionResult>;
  /** Where the test goes, shown on the button. */
  inbox: string;
};

/** Sends one copy of a saved template, with example values, to our own inbox. */
export function TestEmailButton({ templateId, action, inbox }: Props) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setMessage(null);
            const result = await action(templateId);
            setMessage(
              result.ok
                ? { ok: true, text: `Test sent to ${inbox}.` }
                : { ok: false, text: result.errors[FORM_ERROR] ?? "The test email was not sent." },
            );
          })
        }
        className="btn btn-secondary disabled:cursor-wait disabled:opacity-70"
      >
        {pending ? "Sending test…" : `Send a test to ${inbox}`}
      </button>
      <p role="status" className={`text-sm font-semibold ${message?.ok ? "text-green-800" : "text-red-700"}`}>
        {message?.text ?? ""}
      </p>
    </div>
  );
}
