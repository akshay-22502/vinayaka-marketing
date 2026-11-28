"use client";

import { useState } from "react";

type Props = {
  /** The finished email HTML (merge tags already filled in). */
  html: string;
  /** Accessible name of the frame. */
  title: string;
};

const sizes = { phone: 380, desktop: 640 } as const;

/**
 * Shows an email as it will look, in a sandboxed frame (no scripts, no forms, links open
 * nothing), at phone or desktop width.
 */
export function EmailPreview({ html, title }: Props) {
  const [size, setSize] = useState<keyof typeof sizes>("phone");
  const toggle = "inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold";

  return (
    <div>
      <div role="group" aria-label="Preview width" className="flex flex-wrap gap-2">
        {(Object.keys(sizes) as (keyof typeof sizes)[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={size === key}
            onClick={() => setSize(key)}
            className={`${toggle} ${size === key ? "border-navy bg-navy text-white" : "border-slate-300 bg-white text-slate-800 hover:bg-slate-100"}`}
          >
            {key === "phone" ? "Phone" : "Desktop"}
          </button>
        ))}
      </div>
      <div className="mt-3 overflow-x-auto rounded-lg border border-slate-300 bg-slate-100 p-2 sm:p-4">
        <iframe
          title={title}
          sandbox=""
          srcDoc={html}
          style={{ width: sizes[size], maxWidth: size === "phone" ? "100%" : undefined }}
          className="mx-auto block h-[640px] rounded-md border border-slate-200 bg-white"
        />
      </div>
    </div>
  );
}
