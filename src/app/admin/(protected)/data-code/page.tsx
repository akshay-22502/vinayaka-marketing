import type { Metadata } from "next";
import Link from "next/link";
import { DataCodeForm } from "@/components/admin/DataCodeForm";
import { PageHeader } from "@/components/admin/PageHeader";
import { currentSessionId, dataUnlocked, UNLOCK_MINUTES } from "@/lib/admin/data-code";
import { safeDataTarget } from "@/lib/admin/data-code-paths";
import { requireAdmin } from "@/lib/admin/require-admin";

export const metadata: Metadata = { title: "Security code" };

/**
 * Before the Buyers or Suppliers list opens, and before any download of them: a fresh 6-digit
 * code, emailed to the same inbox as the sign-in code. The list pages and export routes send the
 * admin here when this session has no live unlock; after the code, the page opens or the
 * download starts.
 */
export default async function DataCodePage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { userId, supabase } = await requireAdmin();
  const { next: raw } = await searchParams;
  const target = safeDataTarget(raw);

  if (!target) {
    return (
      <>
        <PageHeader title="Security code" intro="This link is not valid. Open the list from the menu again." />
        <Link href="/admin" className="btn btn-secondary mt-6">
          Back to the dashboard
        </Link>
      </>
    );
  }

  const unlocked = await dataUnlocked(userId, await currentSessionId(supabase), target.purpose);
  const intro =
    target.purpose === "export"
      ? `To download the ${target.what}, type a code that we email to the admin inbox. After the code, downloads stay open in this browser for ${UNLOCK_MINUTES.export} minutes.`
      : `To open the ${target.what}, type a code that we email to the admin inbox. After the code, the buyers and suppliers lists stay open in this browser until ${UNLOCK_MINUTES.lists} minutes after you last open one.`;

  return (
    <>
      <Link href="/admin" className="text-sm font-semibold text-navy underline underline-offset-4">
        Dashboard
      </Link>
      <div className="mt-3">
        <PageHeader title={target.purpose === "export" ? "Enter the export code" : "Enter the list code"} intro={intro} />
      </div>
      <div className="mt-6 max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <DataCodeForm next={target.next} purpose={target.purpose} what={target.what} alreadyUnlocked={unlocked} />
      </div>
    </>
  );
}
