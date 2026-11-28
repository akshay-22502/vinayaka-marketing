"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavLink } from "@/lib/nav";

/** True when the page is the link's page or one under it, e.g. a product under Products. */
export function isCurrent(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** The header's links on large screens. The current section is navy with an orange underline. */
export function MainNav({ links }: { links: NavLink[] }) {
  // Never null in the App Router; the fallback only satisfies the types.
  const pathname = usePathname() ?? "";
  return (
    <nav aria-label="Main" className="ml-auto hidden lg:block">
      <ul className="flex items-center gap-7">
        {links.map((link) => {
          const current = isCurrent(pathname, link.href);
          return (
            <li key={link.href}>
              <Link
                href={link.href}
                aria-current={current ? "page" : undefined}
                className={`block border-b-2 py-1.5 text-[15px] font-medium transition-colors hover:text-navy ${
                  current ? "border-orange text-navy" : "border-transparent text-ink"
                }`}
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
