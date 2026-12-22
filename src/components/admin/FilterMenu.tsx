"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

// One filter of a list page as a compact button that says what it is set to ("Country: India").
// Tapping it opens the choices: a dropdown under the button on a wider screen, a sheet from the
// bottom of the screen on a phone. The choices are plain links that change the address, so the
// server page reloads the rows and Back still works, as with the old rows of pills. The chosen
// link carries aria-current="true".
//
// `compact` draws the button as a small funnel for a table's column heading. Its dropdown is
// placed against the screen (not the table), so a table that scrolls sideways does not cut it off.

export type FilterOption = { href: string; label: string; active: boolean };

type Props = {
  /** Short name on the button, e.g. "Country". */
  label: string;
  /** What the filter is set to now, e.g. "All countries" or "India". */
  value: string;
  /** The group's name for screen readers, e.g. "Filter by country". */
  groupLabel: string;
  /** True when the filter narrows the list (anything but its "all" choice). */
  narrowed: boolean;
  options: readonly FilterOption[];
  /** Several choices can be on at once (Contact): the menu stays open after a choice. */
  multi?: boolean;
  /** A short note above the choices, such as how several picks combine. */
  hint?: string;
  /** A small funnel button for a column heading, in place of the labelled chip. */
  compact?: boolean;
};

/** Where a compact menu's dropdown sits on a wider screen: under the button, kept on screen. */
type Place = { top: number; left: number };

const PANEL_WIDTH = 288;

export function FilterMenu({ label, value, groupLabel, narrowed, options, multi = false, hint, compact = false }: Props) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<Place | null>(null);
  // A chip near the right edge opens its dropdown to the left, so the choices stay on the screen.
  const [toLeft, setToLeft] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    // Focus the chosen choice (or the first), so the keyboard starts where you are.
    const links = panel.current?.querySelectorAll<HTMLAnchorElement>("a");
    const current = panel.current?.querySelector<HTMLAnchorElement>('a[aria-current="true"]');
    (current ?? links?.[0])?.focus({ preventScroll: true });

    // A heading's menu: place it under the button on a wider screen; a phone keeps the bottom sheet.
    function placePanel() {
      const box = button.current?.getBoundingClientRect();
      if (!compact || !box || !window.matchMedia("(min-width: 40rem)").matches) {
        setPlace(null);
        return;
      }
      const left = Math.max(8, Math.min(box.left, window.innerWidth - PANEL_WIDTH - 8));
      setPlace({ top: box.bottom + 6, left });
    }
    placePanel();
    // Scrolling would leave a placed dropdown behind its button, so close it.
    function onScroll(event: Event) {
      if (panel.current && event.target instanceof Node && panel.current.contains(event.target)) return;
      setOpen(false);
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    }
    function onPointerDown(event: PointerEvent) {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    if (compact) {
      window.addEventListener("scroll", onScroll, true);
      window.addEventListener("resize", placePanel);
    }
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", placePanel);
    };
  }, [open, compact]);

  // Run again when the value changes: a picked choice makes the chip wider or moves it to a new row.
  useEffect(() => {
    if (!open || compact) return;
    const chip = button.current?.getBoundingClientRect();
    if (chip && panel.current) setToLeft(chip.left + panel.current.offsetWidth + 8 > document.documentElement.clientWidth);
  }, [open, compact, value]);

  return (
    <div ref={root} className="relative shrink-0">
      {compact ? (
        <button
          ref={button}
          type="button"
          aria-expanded={open}
          aria-controls={id}
          aria-label={`Filter ${label.toLowerCase()}: ${value}`}
          title={narrowed ? `${label}: ${value}` : `Filter ${label.toLowerCase()}`}
          onClick={() => setOpen((was) => !was)}
          className={`heading-filter ${narrowed ? "heading-filter-on" : ""}`}
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4" fill="currentColor">
            <path d="M3 4.25A1.25 1.25 0 0 1 4.25 3h11.5a1.25 1.25 0 0 1 .95 2.06L12 10.58v4.67a1 1 0 0 1-.55.9l-2 1A1 1 0 0 1 8 16.25v-5.67L3.3 5.06A1.25 1.25 0 0 1 3 4.25Z" />
          </svg>
        </button>
      ) : (
        <button
          ref={button}
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((was) => !was)}
          className={`filter-chip ${narrowed ? "filter-chip-on" : ""}`}
        >
          <span className="font-medium text-mute [.filter-chip-on_&]:text-white/75">{label}:</span>{" "}
          <span className="max-w-[14rem] truncate">{value}</span>
          <svg aria-hidden="true" viewBox="0 0 20 20" className={`size-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} fill="currentColor">
            <path d="M5.2 7.6a.75.75 0 0 1 1.06.04L10 11.6l3.74-3.96a.75.75 0 1 1 1.08 1.04l-4.28 4.53a.75.75 0 0 1-1.08 0L5.18 8.68a.75.75 0 0 1 .02-1.08Z" />
          </svg>
        </button>
      )}

      {open ? (
        <>
          {/* Phone: dim the page behind the sheet. Tapping it closes the sheet. */}
          <div aria-hidden="true" className="filter-shade" onClick={() => setOpen(false)} />
          <div
            ref={panel}
            id={id}
            role="group"
            aria-label={groupLabel}
            className={`filter-panel font-normal ${toLeft ? "sm:right-0 sm:left-auto" : ""}`}
            style={place ? { position: "fixed", top: place.top, left: place.left, width: PANEL_WIDTH, maxWidth: PANEL_WIDTH } : undefined}
            onClick={(event) => {
              if (!multi && (event.target as HTMLElement).closest("a")) setOpen(false);
            }}
          >
            <div className="flex items-center justify-between gap-3 border-b border-rule px-4 py-3 sm:hidden">
              <p aria-hidden="true" className="text-base font-semibold text-ink">
                {label}
              </p>
              <button type="button" onClick={() => setOpen(false)} className="min-h-11 rounded-md px-3 text-sm font-semibold text-navy">
                Done
              </button>
            </div>
            {hint ? <p className="px-4 pt-3 pb-1 text-sm text-mute">{hint}</p> : null}
            <ul className="max-h-[60vh] overflow-y-auto overscroll-contain p-1.5 sm:max-h-80">
              {options.map((option) => (
                <li key={option.href + option.label}>
                  <Link href={option.href} scroll={false} aria-current={option.active ? "true" : undefined} className="filter-option">
                    <span className="min-w-0 [overflow-wrap:anywhere]">{option.label}</span>
                    <svg aria-hidden="true" viewBox="0 0 20 20" className="filter-check size-5 shrink-0" fill="currentColor">
                      <path d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0Z" />
                    </svg>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </>
      ) : null}
    </div>
  );
}
