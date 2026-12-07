import { portalQuoteState, type PortalQuoteRow } from "@/lib/portal/quotes";

const TONES = {
  open: "bg-orange-wash text-orange-dark",
  done: "bg-green-100 text-green-900",
  waiting: "bg-sky-100 text-sky-900",
  expired: "bg-slate-200 text-slate-800",
} as const;

export function QuoteStateBadge({ quote, today }: { quote: Pick<PortalQuoteRow, "status" | "valid_until" | "buyer_response">; today: string }) {
  const state = portalQuoteState(quote, today);
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES[state.tone]}`}>{state.label}</span>;
}
