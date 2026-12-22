"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { signOut } from "@/app/admin/actions";
import { isActivePage, tabPages, visibleGroups } from "@/lib/admin/nav";
import { FindIcon, QuickFind } from "./QuickFind";

/** Every admin can change their own password, whatever their sections. */
const PASSWORD_PATH = "/admin/account/password";

/**
 * Getting around the admin. From `lg` up: a navy column with Find, the pages by job, and the setup
 * pages folded away. Below that: a short top bar with Find, and a tab bar at the bottom of the
 * screen, in reach of a thumb, whose Menu button opens every page (Escape or a page change closes it).
 */
export function AdminNav({ allowed, name }: { allowed: readonly string[]; name?: string }) {
  // Never null in the App Router; the fallback only satisfies the types.
  const pathname = usePathname() ?? "";
  // Remember which page the menu was opened on: navigating elsewhere closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const [finding, setFinding] = useState(false);
  const [unfolded, setUnfolded] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const groups = useMemo(() => visibleGroups(allowed), [allowed]);
  const tabs = useMemo(() => tabPages(allowed), [allowed]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpenOn(null);
      buttonRef.current?.focus();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      setFinding(true);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <aside className="admin-aside">
        <div className="flex h-14 items-center justify-between gap-3 px-4 lg:h-auto lg:px-5 lg:pt-4 lg:pb-3.5">
          <Link href="/admin" className="flex min-w-0 items-center gap-2.5 rounded-md">
            <Image src="/brand/emblem.svg" alt="" width={136} height={148} unoptimized className="h-8 w-auto shrink-0 lg:h-9" />
            <span className="min-w-0 font-site text-[17px] font-extrabold tracking-[-0.02em]">
              TerraTechBharat<span className="sr-only"> Admin</span>
            </span>
          </Link>
          <button type="button" onClick={() => setFinding(true)} aria-label="Find" className="inline-flex size-11 items-center justify-center rounded-md hover:bg-white/10 lg:hidden">
            <FindIcon className="size-6" />
          </button>
        </div>

        <div className="hidden px-3 pb-3 lg:block">
          <button type="button" onClick={() => setFinding(true)} className="admin-find">
            <FindIcon className="size-4" />
            Find a company or page
          </button>
        </div>

        <nav id="admin-nav" aria-label="Admin" data-open={open} className="admin-menu">
          {groups.map((group) => {
            // The setup pages are always listed on a phone, where the menu is a page of its own.
            const shown = !group.folded || unfolded || group.pages.some(({ href }) => isActivePage(pathname, href));
            const listId = `admin-nav-${group.title ?? "main"}`.replace(/\W+/g, "-").toLowerCase();
            return (
              <div key={group.title ?? "main"} className="mt-5 first:mt-0 lg:mt-3">
                {group.title ? (
                  group.folded ? (
                    <>
                      <p className="admin-menu-title lg:hidden">{group.title}</p>
                      <button type="button" aria-expanded={shown} aria-controls={listId} onClick={() => setUnfolded(!shown)} className="admin-menu-title admin-menu-fold">
                        {group.title}
                        <svg aria-hidden="true" viewBox="0 0 20 20" className={`size-4 ${shown ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M5.5 8l4.5 4.5L14.5 8" />
                        </svg>
                      </button>
                    </>
                  ) : (
                    <p className="admin-menu-title">{group.title}</p>
                  )
                ) : null}
                <ul id={listId} className={`grid grid-cols-2 gap-x-2 lg:grid-cols-1 ${shown ? "" : "lg:hidden"}`}>
                  {group.pages.map(({ label, href }) => (
                    <li key={href}>
                      <Link href={href} aria-current={isActivePage(pathname, href) ? "page" : undefined} className="admin-link">
                        {label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}

          <form action={signOut} className="admin-account">
            {name ? <p className="px-3 pb-1 text-[13px] text-navy-outline">Signed in as {name}</p> : null}
            <div className="grid grid-cols-2 gap-x-2 lg:grid-cols-[auto_auto] lg:justify-between lg:gap-x-0 lg:whitespace-nowrap">
              <Link href={PASSWORD_PATH} aria-current={pathname === PASSWORD_PATH ? "page" : undefined} className="admin-link">
                Change password
              </Link>
              <button type="submit" className="admin-link text-left">
                Sign out
              </button>
            </div>
          </form>
        </nav>
      </aside>

      <nav aria-label="Main pages" className="admin-tabs">
        {tabs.map(({ label, href }) => (
          <Link key={href} href={href} aria-current={!open && isActivePage(pathname, href) ? "page" : undefined} className="admin-tab">
            <TabIcon name={label} />
            {label}
          </Link>
        ))}
        <button ref={buttonRef} type="button" aria-expanded={open} aria-controls="admin-nav" onClick={() => setOpenOn(open ? null : pathname)} className="admin-tab">
          <TabIcon name={open ? "Close" : "Menu"} />
          Menu
        </button>
      </nav>

      <QuickFind open={finding} onClose={() => setFinding(false)} groups={groups} />
    </>
  );
}

const TAB_ICONS: Record<string, string> = {
  Dashboard: "M4 11.5L12 5l8 6.5M6.5 10v9h11v-9",
  Buyers: "M4 20V8l7-3.5V20M11 10h9v10M3 20h18M7 11h1M7 15h1M15 14h1M15 17h1",
  Quotes: "M6 3.5h8.5L19 8v12.5H6zM14 3.5V8.5h5M9 13h7M9 16.5h5",
  Inbox: "M3.5 6h17v12.5h-17zM4 6.5l8 6.5 8-6.5",
  Suppliers: "M3 19V9l5 3V9l5 3V5h7v14zM2.5 19h19",
  Products: "M4 8l8-4 8 4-8 4zM4 12l8 4 8-4M4 16l8 4 8-4",
  Menu: "M4 7h16M4 12h16M4 17h16",
  Close: "M6 6l12 12M18 6L6 18",
};

function TabIcon({ name }: { name: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d={TAB_ICONS[name]} />
    </svg>
  );
}
