import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { signOut } from "@/app/admin/actions";
import { LoginCodeForm } from "@/components/admin/LoginCodeForm";
import { isAdmin, isAdminAccount, LOGIN_PATH, NOT_ADMIN_PATH } from "@/lib/admin/require-admin";
import { RATE_LIMITED_MESSAGE } from "@/lib/admin/rate-limit";
import { getServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Sign-in code" };

const ERRORS: Record<string, string> = {
  limit: RATE_LIMITED_MESSAGE,
  send: "We could not email the sign-in code. Tap \"Email me a new code\" to try again.",
};

/**
 * The second sign-in step: the password was right, and a 6-digit code has been emailed. Only a
 * signed-in admin account whose session has not typed its code yet sees the form.
 */
export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string | string[]; error?: string | string[] }>;
}) {
  const supabase = await getServerClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect(LOGIN_PATH);
  if (await isAdmin(supabase)) redirect("/admin");
  if (!(await isAdminAccount(supabase))) redirect(NOT_ADMIN_PATH);

  const { sent, error } = await searchParams;
  const initialError = typeof error === "string" ? ERRORS[error] : undefined;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="bg-navy text-white">
        <div className="container-page flex h-16 items-center gap-3">
          <Image src="/brand/emblem.svg" alt="" width={136} height={148} unoptimized className="h-10 w-auto shrink-0" />
          <span className="text-lg font-bold tracking-tight">TerraTechBharat Admin</span>
        </div>
      </header>

      <main className="flex flex-1 items-start justify-center px-4 py-10 sm:py-16">
        <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h1 className="text-2xl font-bold tracking-tight text-navy">Enter your sign-in code</h1>
          <p className="mt-1 text-sm text-slate-600">
            {sent === "1" && !initialError
              ? "We emailed a 6-digit code to the inbox set for your codes. It works for 10 minutes."
              : "Type the 6-digit code from the latest sign-in email."}
          </p>
          <div className="mt-6">
            <LoginCodeForm initialError={initialError} />
          </div>
          <form action={signOut} className="mt-6 border-t border-slate-200 pt-4 text-center">
            <button type="submit" className="text-sm font-semibold text-slate-600 underline underline-offset-2 hover:text-navy">
              Cancel and sign out
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
