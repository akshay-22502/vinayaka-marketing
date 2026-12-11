"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/portal", label: "Home" },
  { href: "/portal/quotes", label: "Quotes" },
  { href: "/portal/company", label: "Company" },
  { href: "/portal/team", label: "Team" },
];

/** The portal's tabs, under the header. */
export function PortalNav() {
  const path = usePathname() ?? "";
  return (
    <nav aria-label="Portal" className="border-b border-slate-200 bg-white">
      <ul className="container-page flex gap-1 overflow-x-auto">
        {LINKS.map((link) => {
          const active = link.href === "/portal" ? path === "/portal" : path.startsWith(link.href);
          return (
            <li key={link.href}>
              <Link
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-12 items-center border-b-2 px-3 text-sm font-semibold ${active ? "border-orange text-navy" : "border-transparent text-slate-600 hover:text-navy"}`}
              >
                {link.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
