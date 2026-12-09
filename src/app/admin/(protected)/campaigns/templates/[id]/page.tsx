import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteButton } from "@/components/admin/DeleteButton";
import { EntityForm } from "@/components/admin/EntityForm";
import { PageHeader } from "@/components/admin/PageHeader";
import { TemplateFields } from "@/components/admin/TemplateFields";
import { TestEmailButton } from "@/components/admin/TestEmailButton";
import { CAMPAIGN_REPLY_TO } from "@/lib/admin/campaigns";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import type { TemplateRow } from "@/lib/campaigns/audience";
import { deleteTemplate, saveTemplate, sendTestEmail } from "../../actions";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: id === "new" ? "New email template" : "Email template" };
}

export default async function TemplatePage({ params }: Props) {
  const { supabase } = await requireAdmin("campaigns", "view");
  const { id } = await params;

  let template: TemplateRow | null = null;
  if (id !== "new") {
    if (!UUID_PATTERN.test(id)) notFound();
    const loaded = await supabase.from("email_templates").select("id, name, subject, html, updated_at").eq("id", id).maybeSingle();
    if (loaded.error) throw new Error(`Could not load the template: ${loaded.error.message}`);
    if (!loaded.data) notFound();
    template = loaded.data as TemplateRow;
  }

  return (
    <>
      <Link href="/admin/campaigns/templates" className="text-sm font-semibold text-navy underline underline-offset-4">
        All templates
      </Link>
      <div className="mt-3">
        <PageHeader
          title={template ? template.name : "New email template"}
          intro="Paste or edit the email HTML. The preview updates as you type."
        />
      </div>
      {template ? (
        <div className="mt-4">
          <TestEmailButton templateId={template.id} action={sendTestEmail} inbox={CAMPAIGN_REPLY_TO} />
        </div>
      ) : null}
      <div className="mt-8 max-w-3xl">
        <EntityForm action={saveTemplate} id={template?.id} listHref="/admin/campaigns/templates" submitLabel="Save template">
          <TemplateFields template={template} />
        </EntityForm>
        {template ? (
          <DeleteButton id={template.id} name={template.name} noun="template" action={deleteTemplate} listHref="/admin/campaigns/templates" />
        ) : null}
      </div>
    </>
  );
}
