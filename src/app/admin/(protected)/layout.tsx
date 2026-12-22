import { AdminNav } from "@/components/admin/AdminNav";
import { IdleSignOut } from "@/components/admin/IdleSignOut";
import { allowedPaths } from "@/lib/admin/access";
import { requireAdmin } from "@/lib/admin/require-admin";

/**
 * Frame for every admin page except the login page: the menu (a tab bar on
 * small screens) and the page. It checks the session once for the whole subtree, but pages and actions
 * must call requireAdmin() themselves too: this layout is not rendered again when you
 * move between its pages.
 */
export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const { access } = await requireAdmin();

  return (
    <div className="admin-shell min-h-screen lg:flex">
      <a href="#admin-main" className="skip-link">
        Skip to main content
      </a>
      <IdleSignOut />
      <AdminNav allowed={allowedPaths(access)} name={access.isSuper ? undefined : access.name} />
      <main id="admin-main" tabIndex={-1} className="min-w-0 flex-1 px-4 pt-5 pb-[calc(var(--tabs)+2.5rem)] focus:outline-none sm:px-6 lg:px-10 lg:pt-9">
        <div className="mx-auto w-full max-w-[78rem]">{children}</div>
      </main>
    </div>
  );
}
