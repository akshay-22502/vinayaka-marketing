import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PortalAuthFrame } from "@/components/portal/PortalAuthFrame";
import { PortalEmailForm } from "@/components/portal/PortalLoginForms";
import { cleanPortalEmail } from "@/lib/portal/roles";
import { getServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Sign in" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function PortalLoginPage({ searchParams }: Props) {
  const query = await searchParams;
  const noAccess = query.error === "no-access";

  // A member who is already signed in goes straight in (unless they were just sent here for having no access).
  if (!noAccess) {
    const supabase = await getServerClient();
    const { data } = await supabase.auth.getUser();
    if (data.user) {
      const { count } = await supabase.from("portal_members").select("id", { count: "exact", head: true }).eq("user_id", data.user.id).neq("status", "removed");
      if ((count ?? 0) > 0) redirect("/portal");
    }
  }

  const email = cleanPortalEmail(query.email) ?? undefined;
  return (
    <PortalAuthFrame title="Sign in" intro="For TerraTechBharat buyers. We email you a 6-digit code; there is no password.">
      <PortalEmailForm
        defaultEmail={email}
        initialError={noAccess ? "This account does not have buyer portal access. Sign in with the email your invite was sent to." : undefined}
        initialNotice={query["signed-out"] === "1" ? "You are signed out." : undefined}
      />
      <p className="mt-6 text-sm text-slate-600">
        No access yet? Ask your TerraTechBharat contact, or write to{" "}
        <a href="mailto:info@terratechbharat.com" className="font-semibold text-navy underline underline-offset-4">
          info@terratechbharat.com
        </a>
        .
      </p>
    </PortalAuthFrame>
  );
}
