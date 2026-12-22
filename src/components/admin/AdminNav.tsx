"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { signOut } from "@/app/admin/actions";

type Section = { label: string; href: string };

// Grouped by the job you are doing, so the 19 pages are easy to scan.
const GROUPS: readonly { title: string | null; sections: readonly Section[] }[] = [
  {
    title: null,
    sections: [
      { label: "Dashboard", href: "/admin" },
      { label: "Inbox", href: "/admin/inbox" },
      { label: "Analytics", href: "/admin/analytics" },
    ],
  },
  {
    title: "Selling",
    sections: [
      { label: "Buyers", href: "/admin/buyers" },
      { label: "Buyer types", href: "/admin/buyer-types" },
      { label: "People", href: "/admin/people" },
      { label: "Campaigns", href: "/admin/campaigns" },
      { label: "WhatsApp campaigns", href: "/admin/whatsapp" },
      { label: "Quotes", href: "/admin/quotes" },
      { label: "Quote maker", href: "/admin/quotations" },
      { label: "Price tracker", href: "/admin/prices" },
    ],
  },
  {
    title: "Buying",
    sections: [
      { label: "Suppliers", href: "/admin/suppliers" },
      { label: "Supplier rates", href: "/admin/supplier-rates" },
      { label: "Supplier quotes", href: "/admin/supplier-quotes" },
      { label: "Purchases", href: "/admin/purchases" },
      { label: "Ports", href: "/admin/ports" },
      { label: "Document categories", href: "/admin/document-categories" },
    ],
  },
  {
    title: "Website",
    sections: [
      { label: "Products", href: "/admin/products" },
      { label: "Categories", href: "/admin/categories" },
      { label: "Applications", href: "/admin/applications" },
      { label: "Certifications", href: "/admin/certifications" },
      { label: "Projects", href: "/admin/projects" },
      { label: "Settings", href: "/admin/settings" },
    ],
  },
  {
    title: "Team",
    sections: [
      { label: "Team members", href: "/admin/team" },
      { label: "Roles", href: "/admin/team/roles" },
      { label: "Sign-in log", href: "/admin/team/log" },
    ],
  },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/admin" || href === "/admin/team") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Every admin can change their own password, whatever their sections. */
const PASSWORD_PATH = "/admin/account/password";

const linkClass = "relative flex min-h-11 items-center rounded-md px-3 text-[15px] font-medium lg:min-h-9 lg:text-sm";

/**
 * The navy admin sidebar. From the `lg` breakpoint up it is a fixed column; below that it is
 * a bar with a Menu button that shows or hides the list (a disclosure: Tab reaches every
 * link in order, Escape closes it). The list closes by itself when the page changes.
 */
export function AdminNav({ allowed, name }: { allowed: readonly string[]; name?: string }) {
  // Never null in the App Router; the fallback only satisfies the types.
  const pathname = usePathname() ?? "";
  // Remember which page the menu was opened on: navigating elsewhere closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const buttonRef = useRef<HTMLButtonElement>(null);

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

  return (
    <aside className="sticky top-0 z-30 bg-navy-deep text-white lg:h-screen lg:w-60 lg:shrink-0 lg:overflow-y-auto">
      <div className="flex h-14 items-center justify-between gap-3 px-4 lg:h-[72px]">
        <Link href="/admin" className="flex min-w-0 items-center gap-2 rounded-md">
          <Image src="/brand/emblem.svg" alt="" width={136} height={148} unoptimized className="h-9 w-auto shrink-0" />
          <span className="min-w-0 leading-tight">
            <span className="block text-[15px] font-bold tracking-tight">TerraTechBharat</span>
            <span className="block text-xs font-medium text-on-navy">Admin</span>
          </span>
        </Link>

        <button
          ref={buttonRef}
          type="button"
          aria-expanded={open}
          aria-controls="admin-nav"
          onClick={() => setOpenOn(open ? null : pathname)}
          className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md border border-white/30 px-3 text-[15px] font-semibold text-white hover:bg-white/10 lg:hidden"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
          Menu
        </button>
      </div>

      <nav
        id="admin-nav"
        aria-label="Admin"
        className={`${open ? "block" : "hidden"} max-h-[calc(100dvh-3.5rem)] overflow-y-auto border-t border-white/10 px-3 pb-6 lg:block lg:max-h-none lg:overflow-visible lg:border-0`}
      >
        {GROUPS.map((group) => ({ ...group, sections: group.sections.filter(({ href }) => allowed.includes(href)) }))
          .filter((group) => group.sections.length > 0)
          .map((group) => (
          <div key={group.title ?? "main"} className="mt-4 first:mt-3 lg:first:mt-0">
            {group.title ? <p className="px-3 pb-1 text-[13px] font-semibold text-navy-outline">{group.title}</p> : null}
            <ul className="grid grid-cols-2 gap-x-1 gap-y-0.5 lg:grid-cols-1">
              {group.sections.map(({ label, href }) => {
                const active = isActive(pathname, href);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={active ? "page" : undefined}
                      className={`${linkClass} ${
                        active
                          ? "bg-white/12 text-white before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-orange"
                          : "text-white/80 hover:bg-white/8 hover:text-white"
                      }`}
                    >
                      {label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}

        <form action={signOut} className="mt-5 border-t border-white/10 pt-3">
          {name ? <p className="px-3 pb-1 text-[13px] text-navy-outline">Signed in as {name}</p> : null}
          <Link
            href={PASSWORD_PATH}
            aria-current={pathname === PASSWORD_PATH ? "page" : undefined}
            className={`${linkClass} ${
              pathname === PASSWORD_PATH
                ? "bg-white/12 text-white before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-orange"
                : "text-white/80 hover:bg-white/8 hover:text-white"
            }`}
          >
            Change password
          </Link>
          <button type="submit" className={`${linkClass} w-full text-left text-white/80 hover:bg-white/8 hover:text-white`}>
            Sign out
          </button>
        </form>
      </nav>
    </aside>
  );
}
