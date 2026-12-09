import type { Metadata } from "next";
import Link from "next/link";
import { ExportCodeForm } from "@/components/admin/ExportCodeForm";
import { PageHeader } from "@/components/admin/PageHeader";
import { currentSessionId, EXPORT_UNLOCK_MINUTES, exportUnlocked } from "@/lib/admin/export-code";
import { describeExport, safeExportNext } from "@/lib/admin/export-code-paths";
import { requireAdmin } from "@/lib/admin/require-admin";

export const metadata: Metadata = { title: "Export code" };

/**
 * Before any data export: a fresh 6-digit code, emailed to the same inbox as the sign-in code.
 * The export routes send the admin here when this session has not typed one in the last few
 * minutes; after the code, the download starts.
 */
export default async function ExportCodePage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { userId, supabase } = await requireAdmin();
  const { next: raw } = await searchParams;
  const next = safeExportNext(raw);
  const listHref = next ? next.split("/export")[0]! : "/admin";

  if (!next) {
    return (
      <>
        <PageHeader title="Download data" intro="This download link is not valid. Go back to the list and tap Excel or PDF again." />
        <Link href="/admin" className="btn btn-secondary mt-6">
          Back to the dashboard
        </Link>
      </>
    );
  }

  const unlocked = await exportUnlocked(userId, await currentSessionId(supabase));
  const what = describeExport(next);

  return (
    <>
      <Link href={listHref} className="text-sm font-semibold text-navy underline underline-offset-4">
        Back to the list
      </Link>
      <div className="mt-3">
        <PageHeader
          title="Enter the export code"
          intro={`To download the ${what}, type a code that we email to the admin inbox. After the code, downloads stay open in this browser for ${EXPORT_UNLOCK_MINUTES} minutes.`}
        />
      </div>
      <div className="mt-6 max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <ExportCodeForm next={next} what={what} alreadyUnlocked={unlocked} />
      </div>
    </>
  );
}
