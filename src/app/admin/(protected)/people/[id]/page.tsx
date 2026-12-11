import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteButton } from "@/components/admin/DeleteButton";
import { EntityForm } from "@/components/admin/EntityForm";
import { Field } from "@/components/admin/Field";
import { PageHeader } from "@/components/admin/PageHeader";
import { PersonLinks } from "@/components/admin/PeopleSection";
import { PERSON_TITLES, companyHref, companyValue, parseCompanyValue, personName, type CompanyRef } from "@/lib/admin/people";
import { requireAdmin } from "@/lib/admin/require-admin";
import { UUID_PATTERN } from "@/lib/admin/schemas";
import { countryName } from "@/lib/format";
import { deletePerson, savePerson } from "../actions";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type PersonRow = {
  id: string;
  buyer_id: string | null;
  supplier_id: string | null;
  title: string;
  name: string;
  position: string;
  department: string;
  phone: string;
  mobile: string;
  whatsapp: string;
  email: string;
  linkedin: string;
  address: string;
  notes: string;
  is_primary: boolean;
  updated_at: string;
};

const COLUMNS = "id, buyer_id, supplier_id, title, name, position, department, phone, mobile, whatsapp, email, linkedin, address, notes, is_primary, updated_at";

const TITLE_OPTIONS = [{ value: "", label: "None" }, ...PERSON_TITLES.map((value) => ({ value, label: value }))];

type CompanyOption = { value: string; label: string; name: string };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: id === "new" ? "Add a person" : "Person" };
}

/** Every buyer and supplier, for the Company list: "Name · Buyer, South Africa". */
async function companyOptions(supabase: Awaited<ReturnType<typeof requireAdmin>>["supabase"]): Promise<CompanyOption[]> {
  const [buyers, suppliers] = await Promise.all([
    supabase.from("wholesale_buyers").select("id, company, country").order("company").limit(5000),
    supabase.from("suppliers").select("id, name, country").order("name").limit(5000),
  ]);
  if (buyers.error) throw new Error(`Could not load the buyers: ${buyers.error.message}`);
  if (suppliers.error) throw new Error(`Could not load the suppliers: ${suppliers.error.message}`);
  const options: CompanyOption[] = [
    ...((buyers.data ?? []) as { id: string; company: string; country: string }[]).map((row) => ({
      value: companyValue({ kind: "buyer", id: row.id }),
      label: `${row.company} · Buyer, ${countryName(row.country)}`,
      name: row.company,
    })),
    ...((suppliers.data ?? []) as { id: string; name: string; country: string }[]).map((row) => ({
      value: companyValue({ kind: "supplier", id: row.id }),
      label: `${row.name} · Supplier${row.country ? `, ${row.country}` : ""}`,
      name: row.name,
    })),
  ];
  return options.sort((a, b) => a.label.localeCompare(b.label, "en", { sensitivity: "base" }));
}

function PersonFields({ person, company, companies }: { person: PersonRow | null; company: CompanyRef | null; companies: CompanyOption[] }) {
  return (
    <div key={person?.updated_at ?? "new"} className="space-y-6">
      <Field
        label="Company"
        name="company"
        type="select"
        required
        options={[{ value: "", label: "Choose the company" }, ...companies]}
        defaultValue={company ? companyValue(company) : ""}
      />
      <div className="grid gap-6 sm:grid-cols-[10rem_minmax(0,1fr)]">
        <Field label="Title" name="title" type="select" options={TITLE_OPTIONS} defaultValue={person?.title ?? ""} />
        <Field label="Name" name="name" required maxLength={200} defaultValue={person?.name} hint="First name first, for example Nevon Naidoo." />
      </div>
      <Field label="Position" name="position" maxLength={200} defaultValue={person?.position} hint="For example Sales Manager or Purchase Head." />
      <Field label="Department" name="department" maxLength={200} defaultValue={person?.department} />
      <Field label="Phone" name="phone" type="tel" inputMode="tel" maxLength={100} defaultValue={person?.phone} hint="Office or direct line, with the country code." />
      <Field label="Mobile" name="mobile" type="tel" inputMode="tel" maxLength={100} defaultValue={person?.mobile} hint="With the country code, for example +27 63 029 0809." />
      <Field label="WhatsApp" name="whatsapp" type="tel" inputMode="tel" maxLength={100} defaultValue={person?.whatsapp} hint="Leave blank when it is the mobile number." />
      <Field label="Email" name="email" type="email" inputMode="email" maxLength={200} defaultValue={person?.email} />
      <Field label="LinkedIn" name="linkedin" maxLength={300} spellCheck={false} defaultValue={person?.linkedin} hint="Their profile address, for example linkedin.com/in/name." />
      <Field label="Address" name="address" type="textarea" rows={3} maxLength={500} defaultValue={person?.address} hint="Only when they sit somewhere other than the company's address." />
      <Field label="Notes" name="notes" type="textarea" rows={4} maxLength={5000} defaultValue={person?.notes} hint="For example how you met, languages, best time to call." />
      <div className="flex items-start gap-3 rounded-md border border-slate-300 bg-slate-50 p-4">
        <input
          id="person-primary"
          type="checkbox"
          name="is_primary"
          defaultChecked={person ? person.is_primary : false}
          aria-describedby="person-primary-hint"
          className="mt-0.5 size-5 shrink-0 accent-navy"
        />
        <div>
          <label htmlFor="person-primary" className="block text-base font-semibold text-slate-900">
            Main contact
          </label>
          <p id="person-primary-hint" className="text-sm text-slate-600">
            Campaign emails greet the main contact by first name, and quotations are addressed to them. The first person added to a company becomes the main
            contact by itself.
          </p>
        </div>
      </div>
    </div>
  );
}

export default async function PersonPage({ params, searchParams }: Props) {
  const { supabase } = await requireAdmin("people", "view");
  const { id } = await params;

  if (id === "new") {
    const raw = (await searchParams).company;
    const company = parseCompanyValue(Array.isArray(raw) ? raw[0] : raw);
    const companies = await companyOptions(supabase);
    const known = company && companies.some((option) => option.value === companyValue(company)) ? company : null;
    const companyName = known ? companies.find((option) => option.value === companyValue(known))?.name : undefined;
    const back = known ? companyHref(known) : "/admin/people";
    return (
      <>
        <Link href={back} className="text-sm font-semibold text-navy underline underline-offset-4">
          {companyName ? `Back to ${companyName}` : "All people"}
        </Link>
        <div className="mt-3">
          <PageHeader title="Add a person" intro={companyName ? `At ${companyName}.` : "Someone at one of your buyers or suppliers."} />
        </div>
        <div className="mt-8 max-w-2xl">
          <EntityForm action={savePerson} listHref={back}>
            <PersonFields person={null} company={known} companies={companies} />
          </EntityForm>
        </div>
      </>
    );
  }

  if (!UUID_PATTERN.test(id)) notFound();
  const [personResult, companies] = await Promise.all([supabase.from("people").select(COLUMNS).eq("id", id).maybeSingle(), companyOptions(supabase)]);
  if (personResult.error) throw new Error(`Could not load the person: ${personResult.error.message}`);
  if (!personResult.data) notFound();
  const person = personResult.data as PersonRow;
  const company: CompanyRef | null = person.buyer_id
    ? { kind: "buyer", id: person.buyer_id }
    : person.supplier_id
      ? { kind: "supplier", id: person.supplier_id }
      : null;
  const companyName = company ? companies.find((option) => option.value === companyValue(company))?.name : undefined;
  const back = company ? companyHref(company) : "/admin/people";
  const intro = [person.position, companyName].filter(Boolean).join(", ");

  return (
    <>
      <Link href={back} className="text-sm font-semibold text-navy underline underline-offset-4">
        {companyName ? `Back to ${companyName}` : "All people"}
      </Link>
      <div className="mt-3">
        <PageHeader title={personName(person)} intro={intro || undefined} />
      </div>
      <PersonLinks person={person} />
      <div className="mt-8 max-w-2xl">
        <EntityForm action={savePerson} id={person.id} listHref={back}>
          <PersonFields person={person} company={company} companies={companies} />
        </EntityForm>
        <DeleteButton id={person.id} name={personName(person)} noun="person" action={deletePerson} listHref={back} />
      </div>
    </>
  );
}
