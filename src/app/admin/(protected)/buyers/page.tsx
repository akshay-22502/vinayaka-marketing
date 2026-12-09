import type { Metadata } from "next";
import Link from "next/link";
import { BuyerListControls } from "@/components/admin/BuyerListControls";
import { BuyerStatusBadge } from "@/components/admin/BuyerStatusBadge";
import { ExportLinks } from "@/components/admin/ExportLinks";
import { FilterMenu } from "@/components/admin/FilterMenu";
import { ListSummary, ListToolbar } from "@/components/admin/ListToolbar";
import { PageHeader } from "@/components/admin/PageHeader";
import { ScamBadge } from "@/components/admin/ScamFlag";
import {
  BUYER_COUNTRIES,
  BUYER_PRIORITY_LABELS,
  BUYER_STATUSES,
  BUYER_STATUS_LABELS,
  SCAM_FILTERS,
  SCAM_FILTER_LABELS,
  SCAM_FILTER_SUMMARY,
  buyerPlace,
  buyersHref,
  distinctCities,
  parseBuyerFilters,
  type BuyerCountry,
  type BuyerPriority,
  type BuyerTypeRow,
  type ScamFilter,
} from "@/lib/admin/buyers";
import { CONTACT_FILTERS, CONTACT_FILTER_HINT, CONTACT_FILTER_LABELS, contactSummary, toggleContactFilter } from "@/lib/admin/contact-filters";
import { clampPage, pageCount, rangeForPage } from "@/lib/admin/quote-filters";
import { requireListsUnlocked } from "@/lib/admin/data-code";
import { pageHref } from "@/lib/admin/data-code-paths";
import { requireAdmin } from "@/lib/admin/require-admin";
import { sentCampaignOptions, sentCampaignsFor } from "@/lib/campaigns/buyer-campaigns";
import { applyBuyerFilters, loadBuyerFilterIds } from "@/lib/admin/buyer-list-query";
import { countryName, formatDateIst } from "@/lib/format";

export const metadata: Metadata = { title: "Wholesale buyers" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

type BuyerListRow = {
  id: string;
  company: string;
  country: BuyerCountry;
  buyer_type: string;
  buyer_types: { name: string } | null;
  location: string;
  city: string;
  state: string;
  priority: BuyerPriority | null;
  status: string;
  is_scam: boolean;
};

const LIST_COLUMNS = "id, company, country, buyer_type, buyer_types(name), location, city, state, priority, status, is_scam";
const cell = "px-3 py-3 align-top text-sm text-slate-700";
const headCell = "px-3 py-2.5 text-[13px] font-semibold text-slate-600";
/** What the Emails filter button says: "All", "No campaign yet", or the campaign's name. */
function campaignSummary(campaign: string, options: readonly { id: string; name: string }[]): string {
  if (campaign === "") return "All";
  if (campaign === "none") return "No campaign yet";
  if (campaign === "any") return "Got a campaign";
  return options.find((option) => option.id === campaign)?.name ?? "One campaign";
}

export default async function BuyersPage({ searchParams }: Props) {
  const { userId, supabase } = await requireAdmin();
  const params = await searchParams;
  // The list itself needs a fresh emailed code first (kept open while the lists are in use).
  await requireListsUnlocked(userId, supabase, pageHref("/admin/buyers", params));
  const filters = parseBuyerFilters(params);

  // The City filter offers the cities of the chosen country (or of every buyer). A failed lookup
  // only leaves the filter with "All cities".
  let cityQuery = supabase.from("wholesale_buyers").select("city").neq("city", "");
  if (filters.country) cityQuery = cityQuery.eq("country", filters.country);
  const cityRows = await cityQuery;
  if (cityRows.error) console.error("Could not load the buyer cities", cityRows.error);
  const cities = distinctCities((cityRows.data ?? []) as { city: string }[]);

  // The Type filter offers each type from Admin > Buyer types. A failed lookup only leaves it with "All types".
  const typeRows = await supabase.from("buyer_types").select("id, name, sort_order").order("sort_order").order("name");
  if (typeRows.error) console.error("Could not load the buyer types", typeRows.error);
  const types = (typeRows.data ?? []) as BuyerTypeRow[];

  // The Emails filter offers each campaign that has been sent.
  const campaignOptions = await sentCampaignOptions(supabase);

  // The Emails and Calls filters need the ids of emailed and called buyers.
  const filterIds = await loadBuyerFilterIds(supabase, filters);

  // Counted first, so a page past the end can be pulled back to the last page.
  const countQuery = applyBuyerFilters(supabase.from("wholesale_buyers").select("id", { count: "exact", head: true }), filters, filterIds);
  const counted = await countQuery;
  if (counted.error) throw new Error(`Could not count buyers: ${counted.error.message}`);

  const total = counted.count ?? 0;
  const page = clampPage(filters.page, total);
  const pages = pageCount(total);
  const { from, to } = rangeForPage(page);

  // By company name; the id breaks ties so a buyer never moves between pages.
  const listQuery = applyBuyerFilters(supabase.from("wholesale_buyers").select(LIST_COLUMNS).order("company").order("id").range(from, to), filters, filterIds);
  const listed = await listQuery;
  if (listed.error) throw new Error(`Could not load buyers: ${listed.error.message}`);
  const rows = (listed.data ?? []) as unknown as BuyerListRow[];

  // The date of each listed buyer's latest note and latest logged call. A failed lookup only leaves them empty.
  const lastNote = new Map<string, string>();
  const lastCall = new Map<string, string>();
  if (rows.length > 0) {
    const notes = await supabase
      .from("wholesale_buyer_notes")
      .select("buyer_id, method, created_at")
      .in(
        "buyer_id",
        rows.map((row) => row.id),
      )
      .order("created_at", { ascending: false });
    if (notes.error) console.error("Could not load the latest buyer notes", notes.error);
    for (const note of notes.data ?? []) {
      if (!lastNote.has(note.buyer_id as string)) lastNote.set(note.buyer_id as string, note.created_at as string);
      if (note.method === "call" && !lastCall.has(note.buyer_id as string)) lastCall.set(note.buyer_id as string, note.created_at as string);
    }
  }

  // Which campaigns each listed buyer has been sent.
  const sentCampaigns = await sentCampaignsFor(
    supabase,
    rows.map((row) => row.id),
  );

  const anyFilter = filters.country !== null || filters.city !== "" || filters.status !== null || filters.q !== "" || filters.campaign !== "" || filters.has.length > 0 || filters.called !== "" || filters.scam !== "" || filters.type !== "";

  return (
    <>
      <PageHeader
        title="Wholesale buyers"
        intro="Companies in India, the UAE and Africa that could buy in bulk, and how far each one is with you."
        action={
          <Link href="/admin/buyers/new" className="btn btn-primary">
            New buyer
          </Link>
        }
      />

      <ListToolbar
        search={<BuyerListControls filters={filters} cities={cities} />}
        clearHref={anyFilter ? "/admin/buyers" : null}
        filters={
          <>
            <FilterMenu
              label="Country"
              groupLabel="Filter by country"
              value={filters.country ? countryName(filters.country) : "All"}
              narrowed={filters.country !== null}
              options={[
                { href: buyersHref({ ...filters, country: null, city: "", page: 1 }), label: "All countries", active: filters.country === null },
                ...BUYER_COUNTRIES.map((country) => ({
                  href: buyersHref({ ...filters, country, city: "", page: 1 }),
                  label: countryName(country),
                  active: filters.country === country,
                })),
              ]}
            />
            <FilterMenu
              label="Type"
              groupLabel="Filter by type"
              value={filters.type === "" ? "All" : filters.type === "none" ? "No type" : (types.find((type) => type.id === filters.type)?.name ?? "One type")}
              narrowed={filters.type !== ""}
              options={[
                { href: buyersHref({ ...filters, type: "", page: 1 }), label: "All types", active: filters.type === "" },
                ...types.map((type) => ({
                  href: buyersHref({ ...filters, type: type.id, page: 1 }),
                  label: type.name,
                  active: filters.type === type.id,
                })),
                { href: buyersHref({ ...filters, type: "none", page: 1 }), label: "No type set", active: filters.type === "none" },
              ]}
            />
            <FilterMenu
              label="Status"
              groupLabel="Filter by status"
              value={filters.status ? BUYER_STATUS_LABELS[filters.status] : "All"}
              narrowed={filters.status !== null}
              options={[
                { href: buyersHref({ ...filters, status: null, page: 1 }), label: "All statuses", active: filters.status === null },
                ...BUYER_STATUSES.map((status) => ({
                  href: buyersHref({ ...filters, status, page: 1 }),
                  label: BUYER_STATUS_LABELS[status],
                  active: filters.status === status,
                })),
              ]}
            />
            <FilterMenu
              label="Contact"
              groupLabel="Filter by contact"
              multi
              hint={CONTACT_FILTER_HINT}
              value={contactSummary(filters.has)}
              narrowed={filters.has.length > 0}
              options={[
                { href: buyersHref({ ...filters, has: [], page: 1 }), label: "Any", active: filters.has.length === 0 },
                ...CONTACT_FILTERS.map((filter) => ({
                  href: buyersHref({ ...filters, has: toggleContactFilter(filters.has, filter), page: 1 }),
                  label: CONTACT_FILTER_LABELS[filter],
                  active: filters.has.includes(filter),
                })),
              ]}
            />
            <FilterMenu
              label="Emails"
              groupLabel="Filter by emails"
              value={campaignSummary(filters.campaign, campaignOptions)}
              narrowed={filters.campaign !== ""}
              options={[
                { href: buyersHref({ ...filters, campaign: "", page: 1 }), label: "All buyers", active: filters.campaign === "" },
                { href: buyersHref({ ...filters, campaign: "none", page: 1 }), label: "No campaign yet", active: filters.campaign === "none" },
                { href: buyersHref({ ...filters, campaign: "any", page: 1 }), label: "Got a campaign", active: filters.campaign === "any" },
                ...campaignOptions.map((campaign) => ({
                  href: buyersHref({ ...filters, campaign: campaign.id, page: 1 }),
                  label: `Got ${campaign.name}`,
                  active: filters.campaign === campaign.id,
                })),
              ]}
            />
            <FilterMenu
              label="Calls"
              groupLabel="Filter by calls"
              value={filters.called === "yes" ? "Called" : filters.called === "no" ? "Not called yet" : "All"}
              narrowed={filters.called !== ""}
              options={[
                { href: buyersHref({ ...filters, called: "", page: 1 }), label: "All buyers", active: filters.called === "" },
                { href: buyersHref({ ...filters, called: "yes", page: 1 }), label: "Called", active: filters.called === "yes" },
                { href: buyersHref({ ...filters, called: "no", page: 1 }), label: "Not called yet", active: filters.called === "no" },
              ]}
            />
            <FilterMenu
              label="Scam"
              groupLabel="Filter by scam companies"
              value={SCAM_FILTER_SUMMARY[filters.scam]}
              narrowed={filters.scam !== ""}
              options={(["", ...SCAM_FILTERS] as ScamFilter[]).map((scam) => ({
                href: buyersHref({ ...filters, scam, page: 1 }),
                label: SCAM_FILTER_LABELS[scam],
                active: filters.scam === scam,
              }))}
            />
          </>
        }
      />

      {rows.length === 0 ? (
        <p className="mt-5 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-700">
          {anyFilter ? "No buyers match these filters." : "There are no buyers yet. Add the first one."}
        </p>
      ) : (
        <>
          <ListSummary actions={<ExportLinks listHref={buyersHref({ ...filters, page: 1 })} total={total} noun="buyers" />}>
            Showing {from + 1}–{from + rows.length} of {total} {total === 1 ? "buyer" : "buyers"}
          </ListSummary>
          <div className="admin-table-wrap">
            <table className="w-full min-w-0 border-collapse text-left">
              <caption className="sr-only">Wholesale buyers, by company name</caption>
              <thead className="border-b border-slate-200 bg-slate-50">
                <tr>
                  <th scope="col" className={headCell}>
                    Company
                  </th>
                  <th scope="col" className={`${headCell} hidden sm:table-cell`}>
                    Country
                  </th>
                  <th scope="col" className={`${headCell} hidden md:table-cell`}>
                    Type
                  </th>
                  <th scope="col" className={`${headCell} hidden sm:table-cell`}>
                    Priority
                  </th>
                  <th scope="col" className={`${headCell} hidden sm:table-cell`}>
                    Last note (IST)
                  </th>
                  <th scope="col" className={headCell}>
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {rows.map((row) => {
                  const noted = lastNote.get(row.id);
                  const sent = sentCampaigns.get(row.id) ?? [];
                  const called = lastCall.get(row.id);
                  return (
                    <tr key={row.id} className={row.is_scam ? "bg-red-50 hover:bg-red-100/70" : "hover:bg-slate-50"}>
                      <td className={`${cell} min-w-0 [overflow-wrap:anywhere]`}>
                        {row.is_scam ? (
                          <span className="mr-2 align-middle">
                            <ScamBadge />
                          </span>
                        ) : null}
                        <Link href={`/admin/buyers/${row.id}`} className="font-semibold text-navy underline underline-offset-4 hover:text-navy/80">
                          {row.company}
                        </Link>
                        <span className="mt-1 block text-xs text-slate-600">{buyerPlace(row, countryName(row.country))}</span>
                        {sent.length > 0 ? (
                          <span className="mt-1 block text-xs font-medium text-emerald-800">
                            Emailed: {sent[0].name}
                            {sent.length > 1 ? ` (+${sent.length - 1} more)` : ""}
                            {sent[0].sent_at ? `, ${formatDateIst(sent[0].sent_at)}` : ""}
                          </span>
                        ) : null}
                        {called ? <span className="mt-1 block text-xs font-medium text-sky-800">Called {formatDateIst(called)}</span> : null}
                      </td>
                      <td className={`${cell} hidden sm:table-cell`}>{countryName(row.country)}</td>
                      <td className={`${cell} hidden min-w-0 [overflow-wrap:anywhere] md:table-cell`}>
                        {row.buyer_types?.name ?? "–"}
                        {row.buyer_type ? <span className="mt-1 block text-xs text-slate-600">{row.buyer_type}</span> : null}
                      </td>
                      <td className={`${cell} hidden sm:table-cell`}>{row.priority ? BUYER_PRIORITY_LABELS[row.priority] : "–"}</td>
                      <td className={`${cell} hidden whitespace-nowrap sm:table-cell`}>{noted ? formatDateIst(noted) : "–"}</td>
                      <td className={cell}>
                        <BuyerStatusBadge status={row.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {pages > 1 ? (
        <nav aria-label="Pagination" className="mt-6 flex flex-wrap items-center justify-between gap-3">
          {page > 1 ? (
            <Link href={buyersHref({ ...filters, page: page - 1 })} rel="prev" className="btn btn-secondary">
              Previous
            </Link>
          ) : (
            <span />
          )}
          <p className="text-sm font-semibold text-slate-700">
            Page {page} of {pages}
          </p>
          {page < pages ? (
            <Link href={buyersHref({ ...filters, page: page + 1 })} rel="next" className="btn btn-secondary">
              Next
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </>
  );
}
