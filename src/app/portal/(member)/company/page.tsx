import type { Metadata } from "next";
import Link from "next/link";
import { CompanyDetailsForm } from "@/components/portal/PortalForms";
import { countryName } from "@/lib/format";
import { DELIVERY_LOCATION_COLUMNS, locationLine, taxIdLabel, type CompanyDetails, type DeliveryLocationRow } from "@/lib/portal/company";
import { portalCan } from "@/lib/portal/roles";
import { requirePortal } from "@/lib/portal/session";
import { getServiceClient } from "@/lib/supabase/service";
import { deleteDeliveryLocation, makeDefaultLocation } from "./actions";

export const metadata: Metadata = { title: "Company" };

const NOTES: Record<string, string> = {
  location: "Delivery location saved.",
  deleted: "Delivery location deleted.",
  default: "Default delivery location changed.",
};

const smallButton =
  "inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-navy hover:bg-slate-50";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Company details and delivery locations. Everyone can see them; only an Owner can change them. */
export default async function PortalCompanyPage({ searchParams }: Props) {
  const { current, supabase } = await requirePortal();
  const canEdit = portalCan(current.role, "edit_company");

  // The company row is read by the server for exactly this member's company (buyers cannot read
  // wholesale_buyers, which also holds internal fields); only the fields below are used.
  const [company, locations] = await Promise.all([
    getServiceClient().from("wholesale_buyers").select("company, country, legal_name, tax_id, billing_address, phone, website").eq("id", current.buyer_id).single(),
    supabase.from("buyer_delivery_locations").select(DELIVERY_LOCATION_COLUMNS).eq("buyer_id", current.buyer_id).order("is_default", { ascending: false }).order("created_at"),
  ]);
  if (company.error) throw new Error(`Could not load the company: ${company.error.message}`);
  if (locations.error) throw new Error(`Could not load delivery locations: ${locations.error.message}`);
  const row = company.data as CompanyDetails & { company: string; country: string };
  const list = (locations.data ?? []) as DeliveryLocationRow[];
  const saved = (await searchParams).saved;
  const note = typeof saved === "string" ? NOTES[saved] : undefined;
  const taxLabel = taxIdLabel(row.country);

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-bold tracking-tight text-navy sm:text-3xl [overflow-wrap:anywhere]">{row.company}</h1>
      <p className="mt-1 text-slate-600">{countryName(row.country)}</p>
      {note ? (
        <p role="status" className="mt-4 rounded-md border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
          {note}
        </p>
      ) : null}

      <section aria-labelledby="locations-heading" className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="locations-heading" className="text-lg font-semibold text-navy">
            Delivery locations
          </h2>
          {canEdit ? (
            <Link href="/portal/company/locations/new" className="btn btn-primary">
              Add a location
            </Link>
          ) : null}
        </div>
        <p className="mt-1 text-sm text-slate-600">The ports or sites you want goods delivered to. We quote to the default one unless you ask otherwise.</p>
        {list.length === 0 ? (
          <p className="mt-3 text-slate-600">No delivery locations yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-200 border-y border-slate-200 bg-white">
            {list.map((location) => (
              <li key={location.id} className="px-1 py-4">
                <p className="font-semibold text-slate-900 [overflow-wrap:anywhere]">
                  {locationLine(location)}
                  {location.is_default ? (
                    <span className="ml-2 inline-block rounded-full bg-navy/10 px-2 py-0.5 align-middle text-xs font-semibold text-navy">Default</span>
                  ) : null}
                </p>
                {location.address ? <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700 [overflow-wrap:anywhere]">{location.address}</p> : null}
                {location.contact_name || location.contact_phone ? (
                  <p className="mt-1 text-sm text-slate-700 [overflow-wrap:anywhere]">
                    Contact: {[location.contact_name, location.contact_phone].filter(Boolean).join(", ")}
                  </p>
                ) : null}
                {location.notes ? <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600 [overflow-wrap:anywhere]">{location.notes}</p> : null}
                {canEdit ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link href={`/portal/company/locations/${location.id}`} className={smallButton} aria-label={`Edit ${locationLine(location)}`}>
                      Edit
                    </Link>
                    {!location.is_default ? (
                      <form action={makeDefaultLocation}>
                        <input type="hidden" name="id" value={location.id} />
                        <button type="submit" className={smallButton}>
                          Make default
                        </button>
                      </form>
                    ) : null}
                    <form action={deleteDeliveryLocation}>
                      <input type="hidden" name="id" value={location.id} />
                      <button type="submit" className={`${smallButton} text-red-700`} aria-label={`Delete ${locationLine(location)}`}>
                        Delete
                      </button>
                    </form>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="details-heading" className="mt-10">
        <h2 id="details-heading" className="text-lg font-semibold text-navy">
          Company details
        </h2>
        {canEdit ? (
          <div className="mt-4 rounded-lg border border-slate-200 bg-white p-4 sm:p-6">
            <CompanyDetailsForm details={row} taxLabel={taxLabel} />
          </div>
        ) : (
          <>
            <dl className="mt-3 divide-y divide-slate-200 border-y border-slate-200 bg-white">
              {(
                [
                  ["Registered name", row.legal_name],
                  [taxLabel, row.tax_id],
                  ["Billing address", row.billing_address],
                  ["Phone", row.phone],
                  ["Website", row.website],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="grid gap-1 px-1 py-3 sm:grid-cols-3">
                  <dt className="text-sm font-semibold text-slate-700">{label}</dt>
                  <dd className="whitespace-pre-wrap text-slate-900 [overflow-wrap:anywhere] sm:col-span-2">{value || "Not given yet"}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-sm text-slate-600">Only an Owner of your company can change these.</p>
          </>
        )}
      </section>
    </div>
  );
}
