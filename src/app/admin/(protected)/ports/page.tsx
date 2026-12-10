import type { Metadata } from "next";
import { EntityForm } from "@/components/admin/EntityForm";
import { Field } from "@/components/admin/Field";
import { NoteDeleteButton } from "@/components/admin/NoteDeleteButton";
import { PageHeader } from "@/components/admin/PageHeader";
import { PORT_COLUMNS, PORT_ROLES, PORT_ROLE_LABELS, type PortRole, type PortRow } from "@/lib/admin/ports";
import { requireAdmin } from "@/lib/admin/require-admin";
import { deletePort, savePort } from "./actions";

export const metadata: Metadata = { title: "Ports" };

const LIST_HREF = "/admin/ports";
const editToggle = "inline-flex min-h-11 cursor-pointer items-center rounded-md px-3 text-sm font-semibold text-navy hover:bg-slate-100";

const GROUPS: { role: PortRole; title: string; intro: string }[] = [
  { role: "loading", title: "Ports we ship from", intro: "Ports of loading only, for example where a supplier ships from." },
  { role: "both", title: "Ports we ship from and deliver to", intro: "" },
  { role: "discharge", title: "Ports we deliver to", intro: "Ports of discharge, for example for buyers in Africa." },
];

function PortFields({ port }: { port: PortRow | null }) {
  return (
    <div className="space-y-5">
      <Field label="Port name" name="name" required maxLength={100} defaultValue={port?.name} hint="For example Mundra, or Lagos (Apapa)." />
      <Field label="Country" name="country" required maxLength={60} defaultValue={port?.country} hint="Written out, for example Kenya." />
      <Field
        label="How we use it"
        name="role"
        type="select"
        options={PORT_ROLES.map((value) => ({ value, label: PORT_ROLE_LABELS[value] }))}
        defaultValue={port?.role ?? "discharge"}
      />
      <Field label="Port code (UN/LOCODE)" name="code" maxLength={10} defaultValue={port?.code} hint="Optional. 5 letters, for example KEMBA for Mombasa." />
      <Field label="Notes" name="notes" type="textarea" rows={2} maxLength={500} spellCheck defaultValue={port?.notes} hint="Optional. For example: also serves Uganda by road." />
      <Field label="Order in the list" name="sort_order" inputMode="numeric" maxLength={7} defaultValue={port?.sort_order ?? ""} hint="Smaller numbers come first. Leave empty for 0." />
    </div>
  );
}

export default async function PortsPage() {
  const { supabase } = await requireAdmin("ports", "view");
  const result = await supabase.from("ports").select(PORT_COLUMNS).order("sort_order").order("country").order("name");
  if (result.error) throw new Error(`Could not load the ports: ${result.error.message}`);
  const ports = (result.data ?? []) as PortRow[];

  return (
    <>
      <PageHeader
        title="Ports"
        intro="The ports we ship from and deliver to. A quotation picks its port of loading and port of discharge from this list."
      />

      {GROUPS.map((group) => {
        const list = ports.filter((port) => port.role === group.role);
        const headingId = `ports-${group.role}`;
        return (
          <section key={group.role} aria-labelledby={headingId} className="mt-8 max-w-2xl">
            <h2 id={headingId} className="text-lg font-semibold text-navy">
              {group.title} <span className="text-base font-normal text-slate-600">({list.length})</span>
            </h2>
            {group.intro ? <p className="mt-1 text-sm text-slate-600">{group.intro}</p> : null}
            {list.length === 0 ? (
              <p className="mt-3 text-slate-600">None yet.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {list.map((port) => (
                  <li key={port.id} className="rounded-lg border border-slate-200 bg-white p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 [overflow-wrap:anywhere]">
                        <p className="font-semibold text-slate-900">
                          {port.name}, {port.country}
                          {port.code ? <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-700">{port.code}</span> : null}
                        </p>
                        {port.notes ? <p className="text-sm text-slate-600">{port.notes}</p> : null}
                      </div>
                      <NoteDeleteButton id={port.id} action={deletePort} noun="port" />
                    </div>
                    <details className="mt-2">
                      <summary className={editToggle}>Edit</summary>
                      <div className="mt-3">
                        <EntityForm key={`${port.id}-${port.name}-${port.role}-${port.sort_order}`} action={savePort} id={port.id} listHref={LIST_HREF}>
                          <PortFields port={port} />
                        </EntityForm>
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}

      <section aria-labelledby="add-port-heading" className="mt-10 max-w-2xl rounded-lg border border-slate-200 bg-slate-50 p-4">
        <h2 id="add-port-heading" className="font-semibold text-slate-900">
          Add a port
        </h2>
        <div className="mt-4" role="region" aria-labelledby="add-port-heading">
          <EntityForm key={`new-${ports.length}-${ports.at(-1)?.id ?? "none"}`} action={savePort} listHref={LIST_HREF} submitLabel="Add port">
            <PortFields port={null} />
          </EntityForm>
        </div>
      </section>
    </>
  );
}
