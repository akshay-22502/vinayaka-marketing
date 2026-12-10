import type { Metadata } from "next";
import Link from "next/link";
import { EntityForm } from "@/components/admin/EntityForm";
import { Field } from "@/components/admin/Field";
import { NoteDeleteButton } from "@/components/admin/NoteDeleteButton";
import { PageHeader } from "@/components/admin/PageHeader";
import { buyersHref, type BuyerTypeRow } from "@/lib/admin/buyers";
import { requireAdmin } from "@/lib/admin/require-admin";
import { deleteBuyerType, saveBuyerType } from "./actions";

export const metadata: Metadata = { title: "Buyer types" };

const LIST_HREF = "/admin/buyer-types";
const editToggle =
  "inline-flex min-h-11 cursor-pointer items-center rounded-md px-3 text-sm font-semibold text-navy hover:bg-slate-100";

function TypeFields({ type }: { type: BuyerTypeRow | null }) {
  return (
    <div className="space-y-6">
      <Field label="Name" name="name" required maxLength={80} defaultValue={type?.name} hint="For example Distributor or Government department." />
      <Field
        label="Order in the list"
        name="sort_order"
        inputMode="numeric"
        maxLength={7}
        defaultValue={type?.sort_order ?? ""}
        hint="Smaller numbers come first. Leave empty for 0."
      />
    </div>
  );
}

export default async function BuyerTypesPage() {
  const { supabase } = await requireAdmin("buyer_types", "view");
  const [typesResult, countsResult] = await Promise.all([
    supabase.from("buyer_types").select("id, name, sort_order").order("sort_order").order("name"),
    supabase.from("wholesale_buyers").select("buyer_type_id").not("buyer_type_id", "is", null),
  ]);
  if (typesResult.error) throw new Error(`Could not load the buyer types: ${typesResult.error.message}`);
  if (countsResult.error) throw new Error(`Could not count the buyers: ${countsResult.error.message}`);
  const types = (typesResult.data ?? []) as BuyerTypeRow[];
  const counts = new Map<string, number>();
  for (const row of (countsResult.data ?? []) as { buyer_type_id: string | null }[]) {
    if (row.buyer_type_id) counts.set(row.buyer_type_id, (counts.get(row.buyer_type_id) ?? 0) + 1);
  }

  return (
    <>
      <Link href="/admin/buyers" className="text-sm font-semibold text-navy underline underline-offset-4">
        All buyers
      </Link>
      <div className="mt-3">
        <PageHeader title="Buyer types" intro="The kinds of buyer you can pick on a buyer, such as Trader or Contractor. The buyers list filters by them." />
      </div>

      <section aria-labelledby="types-heading" className="mt-8 max-w-2xl">
        <h2 id="types-heading" className="text-lg font-semibold text-navy">
          Types
        </h2>
        {types.length === 0 ? (
          <p className="mt-3 text-slate-600">No types yet. Add one below.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {types.map((type) => {
              const count = counts.get(type.id) ?? 0;
              return (
                <li key={type.id} className="rounded-lg border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 [overflow-wrap:anywhere]">
                      <p className="font-semibold text-slate-900">{type.name}</p>
                      <p className="text-sm text-slate-600">
                        {count > 0 ? (
                          <Link href={buyersHref({ type: type.id, page: 1 })} className="text-navy underline underline-offset-4">
                            {count === 1 ? "1 buyer" : `${count} buyers`}
                          </Link>
                        ) : (
                          "No buyers"
                        )}{" "}
                        · order {type.sort_order}
                      </p>
                    </div>
                    <NoteDeleteButton id={type.id} action={deleteBuyerType} noun="type" />
                  </div>
                  {count > 0 ? <p className="mt-1 text-sm text-slate-600">Deleting it keeps its buyers, without a type.</p> : null}
                  <details className="mt-2">
                    <summary className={editToggle}>Rename or reorder</summary>
                    <div className="mt-3">
                      <EntityForm key={`${type.name}-${type.sort_order}`} action={saveBuyerType} id={type.id} listHref={LIST_HREF}>
                        <TypeFields type={type} />
                      </EntityForm>
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50 p-4">
          <h3 id="add-type-heading" className="font-semibold text-slate-900">
            Add a type
          </h3>
          <div className="mt-4" role="region" aria-labelledby="add-type-heading">
            <EntityForm key={`new-${types.length}-${types.at(-1)?.id ?? "none"}`} action={saveBuyerType} listHref={LIST_HREF} submitLabel="Add type">
              <TypeFields type={null} />
            </EntityForm>
          </div>
        </div>
      </section>
    </>
  );
}
