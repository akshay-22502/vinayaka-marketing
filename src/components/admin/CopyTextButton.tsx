"use client";

import { useState } from "react";

/** Copies `text` (for example the latest rates) to paste into WhatsApp or an email. */
export function CopyTextButton({ text, label = "Copy", copiedLabel = "Copied" }: { text: string; label?: string; copiedLabel?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
    window.setTimeout(() => setState("idle"), 2500);
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={copy}
        className="btn btn-primary"
      >
        {state === "copied" ? copiedLabel : label}
      </button>
      <span role="status" className="text-sm text-slate-600">
        {state === "failed" ? "Could not copy. Select the text below and copy it." : ""}
      </span>
    </span>
  );
}
