"use client";

import { useEffect, useState } from "react";

type State = "idle" | "working" | "done" | "unknown" | "error";

/** Reads the token from the address and unsubscribes only when the visitor presses the button. */
export function UnsubscribeForm() {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [state, setState] = useState<State>("idle");

  useEffect(() => {
    setToken(new URLSearchParams(window.location.search).get("t"));
  }, []);

  async function confirm() {
    if (!token) return;
    setState("working");
    try {
      const response = await fetch(`/api/unsubscribe?t=${encodeURIComponent(token)}`, { method: "POST" });
      const body = (await response.json().catch(() => ({}))) as { outcome?: string };
      setState(body.outcome === "done" ? "done" : body.outcome === "unknown" ? "unknown" : "error");
    } catch {
      setState("error");
    }
  }

  if (state === "done") {
    return (
      <p role="status" className="mt-6 rounded-lg border border-green-300 bg-green-50 p-4 text-green-900">
        You are unsubscribed. We won&apos;t send you campaign emails again.
      </p>
    );
  }
  // null: the page was opened without a token.
  if (state === "unknown" || token === null) {
    return (
      <p role="alert" className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900">
        This unsubscribe link is not valid. Reply to our email with &quot;unsubscribe&quot;, or write to info@terratechbharat.com, and we will remove you.
      </p>
    );
  }

  return (
    <div className="mt-6 space-y-3">
      {state === "error" ? (
        <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          Something went wrong. Please try again, or write to info@terratechbharat.com.
        </p>
      ) : null}
      <button type="button" onClick={confirm} disabled={!token || state === "working"} className="btn btn-primary disabled:opacity-70">
        {state === "working" ? "Unsubscribing…" : "Unsubscribe"}
      </button>
    </div>
  );
}
