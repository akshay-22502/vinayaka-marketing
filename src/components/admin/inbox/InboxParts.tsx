import Link from "next/link";
import type { LinkedContact } from "@/lib/email/inbox";

/** "14:05" today, "3 Dec" this year, "3 Dec 2025" before that, in India time. */
export function shortDate(iso: string | null, now = new Date()): string {
  if (!iso) return "";
  const date = new Date(iso);
  const zone = "Asia/Kolkata";
  const day = (value: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(value);
  if (day(date) === day(now)) {
    return new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit" }).format(date);
  }
  const sameYear = day(date).slice(0, 4) === day(now).slice(0, 4);
  return new Intl.DateTimeFormat("en-GB", { timeZone: zone, day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) }).format(date);
}

const chip = "inline-flex max-w-full items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold";

/** A small "Buyer: <company>" / "Supplier: <name>" label; a link to their page unless `plain`. */
export function ContactChip({ contact, plain = false }: { contact: LinkedContact; plain?: boolean }) {
  const label = `${contact.kind === "buyer" ? "Buyer" : "Supplier"}: ${contact.name}`;
  const colour = contact.kind === "buyer" ? "bg-orange-wash text-orange-dark" : "bg-navy/10 text-navy";
  const inner = <span className="truncate">{label}</span>;
  if (plain) return <span className={`${chip} ${colour}`}>{inner}</span>;
  return (
    <Link href={`/admin/${contact.kind === "buyer" ? "buyers" : "suppliers"}/${contact.id}`} className={`${chip} ${colour} underline-offset-2 hover:underline`}>
      {inner}
    </Link>
  );
}

/** The paper-clip mark shown beside messages with attachments. */
export function PaperClip({ className = "size-4" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 11.5l-8.6 8.6a5 5 0 01-7.1-7.1l8.6-8.6a3.4 3.4 0 014.8 4.8l-8.6 8.6a1.7 1.7 0 01-2.4-2.4l7.9-7.9" />
    </svg>
  );
}
