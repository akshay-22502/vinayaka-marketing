import type { Metadata } from "next";
import Link from "next/link";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import { DELIVERY_LOCATION_COLUMNS, locationLine, type DeliveryLocationRow } from "@/lib/portal/company";
import { QuoteRequestForm } from "@/components/portal/QuoteRequestForm";
import { loadPortalQuote } from "@/lib/portal/quote-server";
import { categoryNames } from "@/lib/portal/request-server";
import { repeatDetails } from "@/lib/portal/requests";
import { portalCan } from "@/lib/portal/roles";
import { requirePortal } from "@/lib/portal/session";

export const metadata: Metadata = { title: "Ask for a quote" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** The "Ask for a quote" page; ?from=<quotation id> fills it in from an earlier quotation. */
export default async function PortalRequestPage({ searchParams }: Props) {
  const { current, supabase } = await requirePortal();
  const back = (
    <Link href="/portal/quotes" className="text-sm font-semibold text-navy underline underline-offset-4">
      All quotations
    </Link>
  );
  if (!portalCan(current.role, "request_quotes")) {
    return (
      <div className="max-w-2xl">
        {back}
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-navy sm:text-3xl">Ask for a quote</h1>
        <p className="mt-4 text-slate-700">Your role can view quotations but not ask for new ones. Ask an Owner or Buyer in your team.</p>
      </div>
    );
  }

  const from = (await searchParams).from;
  const fromId = typeof from === "string" && UUID_PATTERN.test(from) ? from : "";
  const [names, locations, repeat] = await Promise.all([
    categoryNames(),
    supabase.from("buyer_delivery_locations").select(DELIVERY_LOCATION_COLUMNS).eq("buyer_id", current.buyer_id).order("is_default", { ascending: false }).order("created_at"),
    fromId ? loadPortalQuote(current.buyer_id, fromId) : Promise.resolve(null),
  ]);
  const rows = (locations.data ?? []) as DeliveryLocationRow[];
  const options = rows.map((row) => ({ value: row.id, label: `${locationLine(row)}${row.is_default ? " (default)" : ""}` }));
  // "Request again" picks the location that matches the old quotation's port, else the default one.
  const samePort = repeat?.quote.port_of_discharge ? rows.find((row) => row.kind === "port" && repeat.quote.port_of_discharge?.startsWith(row.name)) : undefined;
  const defaultLocation = samePort?.id ?? rows.find((row) => row.is_default)?.id ?? "";

  return (
    <div className="max-w-2xl">
      {back}
      <h1 className="mt-3 text-2xl font-bold tracking-tight text-navy sm:text-3xl">Ask for a quote</h1>
      <p className="mt-1 text-slate-600">For {current.company}. Our team gets your request right away, and the quotation will appear in your portal.</p>
      <div className="mt-6 rounded-lg border border-slate-200 bg-white p-4 sm:p-6">
        <QuoteRequestForm
          categories={[...names].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label))}
          locations={options}
          defaultLocation={defaultLocation}
          fromQuotationId={repeat ? repeat.quote.id : ""}
          fromQuoteNumber={repeat ? repeat.quote.quote_number : null}
          details={repeat ? repeatDetails(repeat.items) : ""}
        />
      </div>
    </div>
  );
}
