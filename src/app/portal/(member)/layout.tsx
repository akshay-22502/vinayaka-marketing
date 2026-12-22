import Image from "next/image";
import Link from "next/link";
import { signOutPortal, switchPortalCompany } from "@/app/portal/actions";
import { PortalNav } from "@/components/portal/PortalNav";
import { PORTAL_ROLE_LABELS } from "@/lib/portal/roles";
import { requirePortal } from "@/lib/portal/session";

/**
 * Frame of every signed-in portal page: navy bar with the company (a switcher for members of
 * several companies) and sign-out. Pages and actions must call requirePortal() themselves too.
 */
export default async function PortalMemberLayout({ children }: { children: React.ReactNode }) {
  const { memberships, current, email } = await requirePortal();

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <a href="#portal-main" className="skip-link">
        Skip to main content
      </a>
      <header className="bg-navy text-white">
        <div className="container-page flex min-h-16 flex-wrap items-center gap-3 py-2">
          <Link href="/portal" className="flex items-center gap-3">
            <Image src="/brand/emblem.svg" alt="" width={136} height={148} unoptimized className="h-9 w-auto shrink-0" />
            <span className="font-bold tracking-tight">Buyer portal</span>
          </Link>
          <form action={signOutPortal} className="ml-auto">
            <button type="submit" className="inline-flex min-h-11 items-center rounded-md px-3 text-sm font-semibold text-white/90 underline-offset-4 hover:underline">
              Sign out
            </button>
          </form>
        </div>
        <div className="border-t border-white/15">
          <div className="container-page flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
            {memberships.length > 1 ? (
              <form action={switchPortalCompany} className="flex items-center gap-2">
                <label htmlFor="portal-company" className="text-white/80">
                  Company
                </label>
                <select
                  id="portal-company"
                  name="buyer_id"
                  defaultValue={current.buyer_id}
                  className="min-h-11 max-w-[16rem] rounded-md border border-white/30 bg-navy px-2 font-semibold text-white"
                >
                  {memberships.map((m) => (
                    <option key={m.buyer_id} value={m.buyer_id}>
                      {m.company}
                    </option>
                  ))}
                </select>
                <button type="submit" className="inline-flex min-h-11 items-center rounded-md border border-white/30 px-3 font-semibold">
                  Switch
                </button>
              </form>
            ) : (
              <span className="font-semibold [overflow-wrap:anywhere]">{current.company}</span>
            )}
            <span className="text-white/70 [overflow-wrap:anywhere]">
              {email} · {PORTAL_ROLE_LABELS[current.role]}
            </span>
          </div>
        </div>
      </header>
      <PortalNav />
      <main id="portal-main" tabIndex={-1} className="container-page flex-1 py-6 focus:outline-none sm:py-10">
        {children}
      </main>
    </div>
  );
}
