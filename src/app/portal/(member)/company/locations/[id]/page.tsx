import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DeliveryLocationForm } from "@/components/portal/PortalForms";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import { DELIVERY_LOCATION_COLUMNS, type DeliveryLocationRow } from "@/lib/portal/company";
import { deliveryPortOptions } from "@/lib/portal/ports";
import { portalCan } from "@/lib/portal/roles";
import { requirePortal } from "@/lib/portal/session";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: id === "new" ? "Add a delivery location" : "Delivery location" };
}

/** Add (id "new") or change a delivery location. Owners only. */
export default async function PortalLocationPage({ params }: Props) {
  const { current, supabase } = await requirePortal();
  if (!portalCan(current.role, "edit_company")) redirect("/portal/company");
  const { id } = await params;

  let location: DeliveryLocationRow | null = null;
  if (id !== "new") {
    if (!UUID_PATTERN.test(id)) notFound();
    // Row level security only returns the member's own companies' locations; the company check is for a member of several.
    const { data } = await supabase.from("buyer_delivery_locations").select(DELIVERY_LOCATION_COLUMNS).eq("id", id).eq("buyer_id", current.buyer_id).maybeSingle();
    if (!data) notFound();
    location = data as DeliveryLocationRow;
  }
  const ports = await deliveryPortOptions();

  return (
    <div className="max-w-2xl">
      <Link href="/portal/company" className="text-sm font-semibold text-navy underline underline-offset-4">
        Company
      </Link>
      <h1 className="mt-3 text-2xl font-bold tracking-tight text-navy">{location ? "Delivery location" : "Add a delivery location"}</h1>
      <div className="mt-6 rounded-lg border border-slate-200 bg-white p-4 sm:p-6">
        <DeliveryLocationForm location={location} ports={ports} />
      </div>
    </div>
  );
}
