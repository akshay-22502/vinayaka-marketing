import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PortalAuthFrame } from "@/components/portal/PortalAuthFrame";
import { PortalEmailForm } from "@/components/portal/PortalLoginForms";
import { cleanPortalEmail } from "@/lib/portal/roles";
import { getServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Sign in" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function SupplierLoginPage({ searchParams }: Props) {
  const query = await searchParams;
  const noAccess = query.error === "no-access";

  // Someone already signed in with supplier access goes straight in.
  if (!noAccess) {
    const supabase = await getServerClient();
    const { data } = await supabase.auth.getUser();
    if (data.user) {
      const { count } = await supabase
        .from("supplier_portal_members")
        .select("id", { count: "exact", head: true })
        .eq("user_id", data.user.id)
        .neq("status", "removed");
      if ((count ?? 0) > 0) redirect("/supplier");
    }
  }

  const email = cleanPortalEmail(query.email) ?? undefined;
  return (
    <PortalAuthFrame portalName="Supplier portal" title="Supplier sign in" intro="For TerraTechBharat suppliers. We email you a 6-digit code; there is no password.">
      <PortalEmailForm
        kind="supplier"
        defaultEmail={email}
        initialError={noAccess ? "This account does not have supplier portal access. Sign in with the email your login was sent to." : undefined}
        initialNotice={query["signed-out"] === "1" ? "You are signed out." : undefined}
      />
      <p className="mt-6 text-sm text-slate-600">
        No login yet? Write to{" "}
        <a href="mailto:info@terratechbharat.com" className="font-semibold text-navy underline underline-offset-4">
          info@terratechbharat.com
        </a>
        .
      </p>
    </PortalAuthFrame>
  );
}
