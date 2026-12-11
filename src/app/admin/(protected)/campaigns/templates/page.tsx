import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/admin/PageHeader";
import { requireAdmin } from "@/lib/admin/require-admin";
import { formatDateIst } from "@/lib/format";

export const metadata: Metadata = { title: "Email templates" };

type Row = { id: string; name: string; subject: string; updated_at: string };

export default async function TemplatesPage() {
  const { supabase } = await requireAdmin("campaigns", "view");
  const listed = await supabase.from("email_templates").select("id, name, subject, updated_at").order("name").order("id");
  if (listed.error) throw new Error(`Could not load templates: ${listed.error.message}`);
  const rows = (listed.data ?? []) as Row[];

  return (
    <>
      <Link href="/admin/campaigns" className="text-sm font-semibold text-navy underline underline-offset-4">
        All campaigns
      </Link>
      <div className="mt-3">
        <PageHeader
          title="Email templates"
          intro="Saved email designs. You pick one each time you send a campaign."
          action={
            <Link href="/admin/campaigns/templates/new" className="btn btn-primary">
              New template
            </Link>
          }
        />
      </div>

      {rows.length === 0 ? (
        <p className="mt-6 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-700">There are no templates yet. Add the first one.</p>
      ) : (
        <ul className="mt-6 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {rows.map((row) => (
            <li key={row.id} className="px-4 py-3">
              <Link href={`/admin/campaigns/templates/${row.id}`} className="font-semibold text-navy underline underline-offset-4">
                {row.name}
              </Link>
              <p className="mt-1 text-sm text-slate-700 [overflow-wrap:anywhere]">Subject: {row.subject}</p>
              <p className="mt-0.5 text-xs text-slate-500">Last changed {formatDateIst(row.updated_at)}</p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
