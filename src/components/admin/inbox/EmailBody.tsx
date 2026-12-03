"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { framedEmailHtml } from "@/lib/email/inbox";

/**
 * A received email in a sandboxed frame: no scripts, links open in a new tab, and pictures from
 * other sites stay blocked until "Show images" (so a sender's tracking pixel learns nothing).
 * The frame grows to the email's height, so the page scrolls as one on a phone.
 */
export function EmailBody({ html, remoteImages, title }: { html: string; remoteImages: boolean; title: string }) {
  const [showImages, setShowImages] = useState(false);
  const frameRef = useRef<HTMLIFrameElement>(null);

  const fit = useCallback(() => {
    const frame = frameRef.current;
    const doc = frame?.contentDocument;
    if (!frame || !doc?.documentElement) return;
    frame.style.height = `${Math.min(Math.max(doc.documentElement.scrollHeight, 160), 20000) + 4}px`;
  }, []);

  // The frame can finish loading before React attaches onLoad (srcDoc is parsed with the page), so
  // fit once after mounting too, and again when late pictures or fonts change the height.
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    fit();
    const timers = [200, 1000, 3000].map((delay) => window.setTimeout(fit, delay));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [fit, showImages]);

  return (
    <div>
      {remoteImages && !showImages ? (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-2 rounded-md border border-slate-200 bg-slate-50 py-1 pl-3 pr-1 text-sm text-slate-700">
          <span>Pictures from the web are hidden.</span>
          <button type="button" onClick={() => setShowImages(true)} className="min-h-11 rounded-md px-2 font-semibold text-navy underline underline-offset-4">
            Show images
          </button>
        </div>
      ) : null}
      <iframe
        ref={frameRef}
        key={showImages ? "images" : "no-images"}
        title={title}
        // Same origin (without scripts) only so the page can read the email's height.
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        srcDoc={framedEmailHtml(html, showImages)}
        onLoad={fit}
        className="block h-64 w-full rounded-md border border-slate-200 bg-white"
      />
    </div>
  );
}
