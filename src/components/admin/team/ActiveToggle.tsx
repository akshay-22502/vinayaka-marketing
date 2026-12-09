"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FORM_ERROR, type ActionResult } from "@/lib/admin/action-result";

/** Turns a team member off (they are signed out and cannot sign in) or on again. */
export function ActiveToggle({ id, active, action }: { id: string; active: boolean; action: (id: string, active: boolean) => Promise<ActionResult> }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run() {
    setError(null);
    startTransition(async () => {
      const result = await action(id, !active);
      if (result.ok) router.refresh();
      else setError(result.errors[FORM_ERROR] ?? "Could not save. Please try again.");
    });
  }

  return (
    <div>
      <button type="button" onClick={run} disabled={pending} className={active ? "btn btn-secondary" : "btn btn-primary"}>
        {pending ? "Saving…" : active ? "Turn off access" : "Turn access back on"}
      </button>
      {error ? (
        <p role="alert" className="mt-2 text-sm font-medium text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}
