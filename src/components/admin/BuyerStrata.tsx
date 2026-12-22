import Link from "next/link";
import { BUYER_STATUS_LABELS, buyersHref, type BuyerStatus } from "@/lib/admin/buyers";

// Where the buyers stand, drawn like the ground in one of our cuts: the untouched ones are the
// light layer on top, and every step closer to an order lies deeper and darker. A layer is as thick
// as its share of the buyers (never too thin to read or tap), and opens its buyers.

const LAYERS: readonly { status: BuyerStatus; className: string }[] = [
  { status: "not_contacted", className: "bg-[#f5e9df] text-ink hover:bg-[#f0dfd1]" },
  { status: "contacted", className: "bg-[#e6cab4] text-ink hover:bg-[#dfbea4]" },
  { status: "in_discussion", className: "bg-[#d2a07d] text-ink hover:bg-[#ca936d]" },
  { status: "quoted", className: "bg-copper text-white hover:bg-copper-deep" },
  { status: "onboarded", className: "bg-earth text-white hover:bg-[#4a3020]" },
];

const THINNEST = 2.75; // rem
const SHARED = 11; // rem, divided by share

export function BuyerStrata({ counts }: { counts: Record<BuyerStatus, number> }) {
  const total = LAYERS.reduce((sum, { status }) => sum + counts[status], 0);
  return (
    <>
      <ul className="mt-3 overflow-hidden rounded-md">
        {LAYERS.map(({ status, className }) => (
          <li key={status} className="border-t-2 border-white first:border-t-0">
            <Link
              href={buyersHref({ status, scam: "hide" })}
              prefetch={false}
              className={`flex items-center justify-between gap-3 px-4 transition-colors ${className}`}
              style={{ minHeight: `${(THINNEST + (total > 0 ? (counts[status] / total) * SHARED : 0)).toFixed(2)}rem` }}
            >
              <span className="text-sm font-semibold">{BUYER_STATUS_LABELS[status]}</span>
              <span className="font-site text-xl font-bold">{counts[status]}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-2.5 text-sm text-mute">
        <Link href={buyersHref({ status: "not_interested", scam: "hide" })} prefetch={false} className="underline decoration-rule-strong underline-offset-4 hover:text-navy">
          {counts.not_interested} not interested
        </Link>
      </p>
    </>
  );
}
