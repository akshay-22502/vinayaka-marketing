import type { Metadata } from "next";
import { EntityForm } from "@/components/admin/EntityForm";
import { Field } from "@/components/admin/Field";
import { PageHeader } from "@/components/admin/PageHeader";
import { OWN_PASSWORD_HINT } from "@/lib/admin/own-password";
import { requireAdmin } from "@/lib/admin/require-admin";
import { changeOwnPassword } from "./actions";

export const metadata: Metadata = { title: "Change password" };

/** Every admin, super admin or team member, changes their own sign-in password here. */
export default async function ChangePasswordPage() {
  await requireAdmin();
  return (
    <>
      <PageHeader
        title="Change password"
        intro="Type your current password, then your new one twice. You stay signed in on this phone or computer; anywhere else you are signed out. Next time, sign in with the new password (the emailed code is still needed)."
      />
      <div className="mt-6 max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <EntityForm action={changeOwnPassword} listHref="/admin" submitLabel="Change password">
          <Field label="Current password" name="current_password" type="password" required maxLength={200} autoComplete="current-password" />
          <Field label="New password" name="new_password" type="password" required maxLength={72} hint={OWN_PASSWORD_HINT} autoComplete="new-password" />
          <Field label="New password again" name="confirm_password" type="password" required maxLength={72} autoComplete="new-password" />
        </EntityForm>
      </div>
    </>
  );
}
