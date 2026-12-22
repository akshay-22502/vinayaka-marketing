"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { findRecords, type FoundRecord } from "@/app/admin/find-actions";
import { findPages, type NavGroup } from "@/lib/admin/nav";

// Find: type part of a name and go straight to a buyer, a supplier, a quotation or a page of the
// admin. Opened from the menu, the phone's top bar, or with Ctrl K / Cmd K.

const DELAY_MS = 220;

type Result = { key: string; label: string; detail: string; kind: string; href: string };

export function QuickFind({ open, onClose, groups }: { open: boolean; onClose: () => void; groups: readonly NavGroup[] }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const listId = useId();
  const [text, setText] = useState("");
  const [found, setFound] = useState<{ query: string; records: FoundRecord[]; failed: boolean }>({ query: "", records: [], failed: false });
  const [picked, setPicked] = useState(0);
  const query = text.trim();

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);

  useEffect(() => {
    if (query.length < 2) return;
    let current = true;
    const timer = setTimeout(() => {
      findRecords(query)
        .then((records) => current && setFound({ query, records, failed: false }))
        .catch(() => current && setFound({ query, records: [], failed: true }));
    }, DELAY_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query]);

  const searching = query.length >= 2 && found.query !== query;
  const results: Result[] = useMemo(() => {
    const pages = findPages(groups, query).map((page) => ({ key: page.href, label: page.label, detail: "", kind: "Page", href: page.href }));
    // While the next search runs, the last results stay so the list does not flicker.
    const records = query.length < 2 ? [] : found.records.map((record) => ({ key: record.href, ...record }));
    return [...records, ...pages];
  }, [groups, query, found.records]);
  const active = Math.min(picked, Math.max(results.length - 1, 0));

  function go(href: string) {
    setText("");
    setPicked(0);
    onClose();
    router.push(href);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (results.length > 0) setPicked((active + (event.key === "ArrowDown" ? 1 : results.length - 1)) % results.length);
    } else if (event.key === "Enter" && results[active] && !searching) {
      event.preventDefault();
      go(results[active].href);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-label="Find"
      onClose={onClose}
      onClick={(event) => {
        // A tap on the dimmed page (the dialog's own backdrop) closes it.
        if (event.target === dialog.current) onClose();
      }}
      className="find-dialog"
    >
      <div className="flex items-center gap-3 border-b border-rule px-4">
        <FindIcon className="size-5 shrink-0 text-mute" />
        <input
          autoFocus
          type="text"
          role="combobox"
          aria-label="Find a buyer, supplier, quotation or page"
          aria-expanded={results.length > 0}
          aria-controls={listId}
          aria-activedescendant={results[active] ? `${listId}-${active}` : undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder="Company, quotation number or page"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setPicked(0);
          }}
          onKeyDown={onKeyDown}
          className="find-input"
        />
        <button type="button" onClick={onClose} className="min-h-11 shrink-0 px-1 text-sm font-semibold text-navy">
          Close
        </button>
      </div>
      <ul id={listId} role="listbox" aria-label="Results" className="max-h-[min(60dvh,26rem)] overflow-y-auto p-2">
        {results.map((result, index) => (
          <li
            key={result.key}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === active}
            onPointerMove={() => setPicked(index)}
            onClick={() => go(result.href)}
            className={`flex min-h-12 cursor-pointer items-center justify-between gap-4 rounded-md px-3 py-1.5 ${index === active ? "bg-tint" : ""}`}
          >
            <span className="min-w-0">
              <span className="block truncate font-semibold text-navy">{result.label}</span>
              {result.detail ? <span className="block truncate text-sm text-mute">{result.detail}</span> : null}
            </span>
            <span className="shrink-0 text-sm text-mute">{result.kind}</span>
          </li>
        ))}
      </ul>
      <p role="status" className={results.length > 0 && !found.failed ? "sr-only" : "px-5 pt-1 pb-5 text-sm text-mute"}>
        {query === ""
          ? "Type part of a name."
          : found.failed && found.query === query
            ? "The search did not work. Check your connection and try again."
            : searching || query.length < 2
              ? "Keep typing."
              : results.length === 0
                ? "Nothing with that name."
                : `${results.length} found`}
      </p>
    </dialog>
  );
}

export function FindIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <circle cx="9" cy="9" r="5.25" />
      <path d="M13 13l3.75 3.75" />
    </svg>
  );
}
