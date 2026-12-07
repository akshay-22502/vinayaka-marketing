import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/admin/PageHeader";
import { containsPattern } from "@/lib/admin/buyers";
import { PEOPLE_SEARCH_COLUMNS, orFilterText, parsePeopleFilters, peopleHref, personName } from "@/lib/admin/people";
import { clampPage, pageCount, rangeForPage } from "@/lib/admin/quote-filters";
import { safeMailto } from "@/lib/admin/quote-view";
import { requireAdmin } from "@/lib/admin/require-admin";
import { telHref, whatsappHref } from "@/lib/contact";
import { countryName } from "@/lib/format";

export const metadata: Metadata = { title: "People" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

type PersonListRow = {
  id: string;
  title: string;
  name: string;
  position: string;
  phone: string;
  mobile: string;
  whatsapp: string;
  email: string;
  is_primary: boolean;
  buyer: { id: string; company: string; country: string } | null;
  supplier: { id: string; name: string; country: string } | null;
};

const SELECT =
  "id, title, name, position, phone, mobile, whatsapp, email, is_primary, buyer:wholesale_buyers(id, company, country), supplier:suppliers(id, name, country)";

const searchInput =
  "mt-1.5 block min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 shadow-sm";
const cell = "px-3 py-3 align-top text-sm text-slate-700";
const headCell = "px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-slate-700";
const pill = "inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold";
const pillIdle = "border-slate-300 bg-white text-slate-800 hover:bg-slate-100";
const pillActive = "border-navy bg-navy text-white";
const smallLink = "font-semibold text-navy underline underline-offset-4";

const KIND_OPTIONS = [
  { value: "", label: "Everyone" },
  { value: "buyer", label: "At buyers" },
  { value: "supplier", label: "At suppliers" },
] as const;

export default async function PeoplePage({ searchParams }: Props) {
  const { supabase } = await requireAdmin();
  const filters = parsePeopleFilters(await searchParams);

  // The search looks in the person's own fields and in the company name: companies whose name
  // matches are looked up first, and their people are included.
  const text = orFilterText(filters.q);
  let orFilter: string | null = null;
  if (text !== "") {
    const pattern = containsPattern(text);
    const [buyers, suppliers] = await Promise.all([
      filters.kind === "supplier" ? null : supabase.from("wholesale_buyers").select("id").ilike("company", pattern).limit(200),
      filters.kind === "buyer" ? null : supabase.from("suppliers").select("id").ilike("name", pattern).limit(200),
    ]);
    if (buyers?.error) console.error("Could not search buyer names for people", buyers.error);
    if (suppliers?.error) console.error("Could not search supplier names for people", suppliers.error);
    const parts: string[] = PEOPLE_SEARCH_COLUMNS.map((column) => `${column}.ilike.*${text}*`);
    const buyerIds = ((buyers?.data ?? []) as { id: string }[]).map((row) => row.id);
    const supplierIds = ((suppliers?.data ?? []) as { id: string }[]).map((row) => row.id);
    if (buyerIds.length > 0) parts.push(`buyer_id.in.(${buyerIds.join(",")})`);
    if (supplierIds.length > 0) parts.push(`supplier_id.in.(${supplierIds.join(",")})`);
    orFilter = parts.join(",");
  }

  function narrow<Q extends { not: (column: string, operator: string, value: null) => Q; or: (filter: string) => Q }>(query: Q): Q {
    let narrowed = query;
    if (filters.kind === "buyer") narrowed = narrowed.not("buyer_id", "is", null);
    if (filters.kind === "supplier") narrowed = narrowed.not("supplier_id", "is", null);
    if (orFilter) narrowed = narrowed.or(orFilter);
    return narrowed;
  }

  const counted = await narrow(supabase.from("people").select("id", { count: "exact", head: true }));
  if (counted.error) throw new Error(`Could not count people: ${counted.error.message}`);
  const total = counted.count ?? 0;
  const page = clampPage(filters.page, total);
  const pages = pageCount(total);
  const { from, to } = rangeForPage(page);

  const listed = await narrow(supabase.from("people").select(SELECT)).order("name").order("id").range(from, to);
  if (listed.error) throw new Error(`Could not load people: ${listed.error.message}`);
  const rows = (listed.data ?? []) as unknown as PersonListRow[];

  const anyFilter = filters.q !== "" || filters.kind !== "";

  return (
    <>
      <PageHeader
        title="People"
        intro="The people you deal with at your buyers and suppliers. Add someone from their company's page, or here."
        action={
          <Link href="/admin/people/new" className="btn btn-primary">
            Add a person
          </Link>
        }
      />

      <form action="/admin/people" method="get" role="search" className="mt-6 grid max-w-2xl gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        {filters.kind ? <input type="hidden" name="kind" value={filters.kind} /> : null}
        <div className="min-w-0">
          <label htmlFor="people-search" className="text-sm font-semibold text-slate-800">
            Search by name, position, company, email or phone
          </label>
          <input id="people-search" name="q" type="search" defaultValue={filters.q} maxLength={100} className={searchInput} />
        </div>
        <button type="submit" className="btn btn-secondary">
          Search
        </button>
      </form>

      <div role="group" aria-label="Show people at" className="mt-4 flex flex-wrap items-center gap-2">
        {KIND_OPTIONS.map((option) => {
          const active = filters.kind === option.value;
          return (
            <Link
              key={option.value || "all"}
              href={peopleHref({ ...filters, kind: option.value, page: 1 })}
              aria-current={active ? "true" : undefined}
              className={`${pill} ${active ? pillActive : pillIdle}`}
            >
              {option.label}
            </Link>
          );
        })}
      </div>
      {anyFilter ? (
        <p className="mt-2">
          <Link href="/admin/people" className="inline-flex min-h-11 items-center text-sm font-semibold text-navy underline underline-offset-4">
            Clear filters
          </Link>
        </p>
      ) : null}

      {rows.length === 0 ? (
        <p className="mt-6 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-slate-700">
          {anyFilter ? "No people match this search." : "There are no people yet. Open a buyer or supplier and tap Add a person."}
        </p>
      ) : (
        <>
          <p className="mt-6 text-sm text-slate-600">
            Showing {from + 1}–{from + rows.length} of {total} {total === 1 ? "person" : "people"}
          </p>
          <div className="mt-2 overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-0 border-collapse text-left">
              <caption className="sr-only">People, by name</caption>
              <thead className="bg-slate-100">
                <tr>
                  <th scope="col" className={headCell}>
                    Person
                  </th>
                  <th scope="col" className={headCell}>
                    Company
                  </th>
                  <th scope="col" className={`${headCell} hidden md:table-cell`}>
                    Contact
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {rows.map((row) => {
                  const company = row.buyer
                    ? { href: `/admin/buyers/${row.buyer.id}`, name: row.buyer.company, line: `Buyer, ${countryName(row.buyer.country)}` }
                    : row.supplier
                      ? { href: `/admin/suppliers/${row.supplier.id}`, name: row.supplier.name, line: `Supplier${row.supplier.country ? `, ${row.supplier.country}` : ""}` }
                      : null;
                  const call = telHref(row.mobile) ?? telHref(row.phone);
                  const whatsapp = whatsappHref(row.whatsapp || row.mobile);
                  const mailto = safeMailto(row.email);
                  return (
                    <tr key={row.id} className="hover:bg-slate-50">
                      <td className={`${cell} min-w-0 [overflow-wrap:anywhere]`}>
                        <Link href={`/admin/people/${row.id}`} className="font-semibold text-navy underline underline-offset-4 hover:text-navy/80">
                          {personName(row)}
                        </Link>
                        {row.position ? <span className="mt-1 block text-xs text-slate-600">{row.position}</span> : null}
                        {row.is_primary ? <span className="mt-1 block text-xs font-semibold text-navy">Main contact</span> : null}
                      </td>
                      <td className={`${cell} min-w-0 [overflow-wrap:anywhere]`}>
                        {company ? (
                          <>
                            <Link href={company.href} className="text-navy underline underline-offset-4">
                              {company.name}
                            </Link>
                            <span className="mt-1 block text-xs text-slate-600">{company.line}</span>
                          </>
                        ) : (
                          "–"
                        )}
                      </td>
                      <td className={`${cell} hidden min-w-0 [overflow-wrap:anywhere] md:table-cell`}>
                        <span className="flex flex-wrap gap-x-3 gap-y-1">
                          {call ? (
                            <a href={call} className={smallLink}>
                              Call
                            </a>
                          ) : null}
                          {whatsapp ? (
                            <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={smallLink}>
                              WhatsApp
                            </a>
                          ) : null}
                          {mailto ? (
                            <a href={mailto} className={smallLink}>
                              Email
                            </a>
                          ) : null}
                          {!call && !whatsapp && !mailto ? "–" : null}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {pages > 1 ? (
            <nav aria-label="Pages" className="mt-4 flex flex-wrap items-center gap-3">
              {page > 1 ? (
                <Link href={peopleHref({ ...filters, page: page - 1 })} className="btn btn-secondary">
                  Previous
                </Link>
              ) : null}
              <span className="text-sm text-slate-600">
                Page {page} of {pages}
              </span>
              {page < pages ? (
                <Link href={peopleHref({ ...filters, page: page + 1 })} className="btn btn-secondary">
                  Next
                </Link>
              ) : null}
            </nav>
          ) : null}
        </>
      )}
    </>
  );
}
