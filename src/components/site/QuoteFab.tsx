"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

// /products/<category>/<product>: the segment after the category is the product slug.
const PRODUCT_PATH = /^\/products\/[^/]+\/([^/]+)\/?$/;

// Pages that hold the quote form themselves: the button would only sit on top of it.
const PAGES_WITH_THE_FORM = new Set(["/quote", "/contact"]);

/**
 * Floating "Request a quote" button, bottom right on every public page. On a
 * product page it opens the quote form with that product selected
 * (`/quote?product=<slug>`). It hides on the pages that contain the form
 * (/quote and /contact). While a page's own quote buttons are on screen (marked `data-hero-cta`,
 * as in the home hero) it steps aside, so it does not cover the opening screen twice over.
 */
export function QuoteFab() {
  // Never null in the App Router; the fallback only satisfies the types.
  const pathname = usePathname() ?? "";
  const [heroInView, setHeroInView] = useState(false);

  useEffect(() => {
    const target = document.querySelector("[data-hero-cta]");
    if (!target) {
      setHeroInView(false);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => setHeroInView(entry.isIntersecting));
    observer.observe(target);
    return () => observer.disconnect();
  }, [pathname]);

  if (PAGES_WITH_THE_FORM.has(pathname.replace(/\/+$/, "") || "/")) return null;

  const productSlug = PRODUCT_PATH.exec(pathname)?.[1];
  const href = productSlug ? `/quote?product=${productSlug}` : "/quote";

  return (
    <Link
      href={href}
      data-testid="quote-fab"
      aria-hidden={heroInView || undefined}
      tabIndex={heroInView ? -1 : undefined}
      className={`fixed bottom-4 right-4 z-50 inline-flex min-h-12 items-center gap-2 rounded-md bg-orange px-5 py-3 text-[15px] font-bold text-on-orange shadow-[0_10px_30px_-10px_rgba(27,47,85,0.55)] transition-[background-color,opacity,translate] duration-300 ease-out hover:bg-orange-hover sm:bottom-6 sm:right-6 ${heroInView ? "pointer-events-none translate-y-4 opacity-0" : ""}`}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M7 3h7l5 5v13H7z" />
        <path d="M14 3v5h5M10 13h6M10 17h6" />
      </svg>
      Request a quote
    </Link>
  );
}
