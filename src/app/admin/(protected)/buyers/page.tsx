import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { BuyerListControls } from "@/components/admin/BuyerListControls";
import { BuyerStatusBadge } from "@/components/admin/BuyerStatusBadge";
import { ExportLinks } from "@/components/admin/ExportLinks";
import { canView } from "@/lib/admin/access";
import { FilterMenu, type FilterOption } from "@/components/admin/FilterMenu";
import { ListSummary, ListToolbar } from "@/components/admin/ListToolbar";
import { LogStatusBadge } from "@/components/admin/LogStatusBadge";
import { QuickContact } from "@/components/admin/QuickContact";
import { PageHeader } from "@/components/admin/PageHeader";
import { ScamBadge } from "@/components/admin/ScamFlag";
import {
  BUYER_COUNTRIES,
  buyerCountryLabel,
  hasAllAfrica,
  toggleAllAfrica,
  toggleBuyerCountry,
  BUYER_PRIORITIES,
  BUYER_PRIORITY_LABELS,
  BUYER_SORTS,
  MAPS_FILTERS,
  MAPS_FILTER_LABELS,
  MAPS_FILTER_SUMMARY,
  BUYER_STATUSES,
  BUYER_STATUS_LABELS,
  SCAM_FILTERS,
  SCAM_FILTER_LABELS,
  SCAM_FILTER_SUMMARY,
  buyerPlace,
  companyWhatsapp,
  buyersHref,
  googleMapsHref,
  distinctCities,
  openingBuyerFilters,
  type BuyerCountry,
  type BuyerFilters,
  type BuyerPriority,
  type BuyerSort,
  type BuyerTypeRow,
  type MapsFilter,
  type PriorityFilter,
  type ScamFilter,
} from "@/lib/admin/buyers";
import { CONTACT_FILTERS, CONTACT_FILTER_HINT, CONTACT_FILTER_LABELS, contactSummary, toggleContactFilter } from "@/lib/admin/contact-filters";
import { clampPage, pageCount, rangeForPage } from "@/lib/admin/quote-filters";
import { requireAdmin } from "@/lib/admin/require-admin";
import { sentCampaignOptions } from "@/lib/campaigns/buyer-campaigns";
import { CALL_LOG_STATUSES, CAMPAIGN_LOG_STATUSES, EMAIL_LOG_STATUSES, logFilterSummary } from "@/lib/admin/buyer-logs";
import { applyBuyerFilters, loadBuyerFilterIds, sortedBuyerIds } from "@/lib/admin/buyer-list-query";
import { BUYER_SORT_LABELS, headingSort, sortLabel } from "@/lib/admin/buyer-sort";
import { telHref, whatsappHref } from "@/lib/contact";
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
  email_status: string | null;
  call_status: string | null;
  call_back_on: string | null;
  campaign_status: string | null;
  phone: string;
  mobile: string;
  whatsapp: string;
  google_maps_url: string | null;
  google_hours: string | null;
  google_phone: string | null;
};

const LIST_COLUMNS =
  "id, company, country, buyer_type, buyer_types(name), location, city, state, priority, status, is_scam, email_status, call_status, call_back_on, campaign_status, phone, mobile, whatsapp, google_maps_url, google_hours, google_phone";
const cell = "px-3 py-3 align-top text-sm text-ink";
const headCell = "px-3 py-2.5 text-[13px] font-semibold text-mute";
const dash = <span className="text-slate-400">–</span>;
const mapLink = "font-semibold text-navy underline underline-offset-4 hover:text-navy/80";

/**
 * The buyer's Google listing in a few lines: a link to the map (in a new tab), the phone it lists
 * and its hours. Each part is left out when the lookup found nothing; "–" when it found none.
 */
function GoogleListing({ row }: { row: BuyerListRow }) {
  const map = googleMapsHref(row.google_maps_url);
  const phone = row.google_phone?.trim() ?? "";
  const call = telHref(phone);
  const hours = row.google_hours?.trim() ?? "";
  if (!map && phone === "" && hours === "") return dash;
  return (
    <div className="flex flex-col items-start gap-1">
      {map ? (
        <a href={map} target="_blank" rel="noopener noreferrer" className={mapLink} aria-label={`${row.company} on Google Maps (opens in a new tab)`}>
          Map
        </a>
      ) : null}
      {phone !== "" ? (
        call ? (
          <a href={call} className="whitespace-nowrap text-ink underline underline-offset-4 hover:text-navy">
            {phone}
          </a>
        ) : (
          <span className="[overflow-wrap:anywhere]">{phone}</span>
        )
      ) : null}
      {hours !== "" ? <span className="text-xs text-mute [overflow-wrap:anywhere]">{hours}</span> : null}
    </div>
  );
}
/** The options of a log filter (Email log, Call log, Campaign log): all, none yet, any, then each status. */
function logFilterOptions(kind: "email" | "call" | "campaign", filters: BuyerFilters, key: "emailLog" | "callLog" | "campaignLog") {
  const statuses: readonly string[] = kind === "email" ? EMAIL_LOG_STATUSES : kind === "call" ? CALL_LOG_STATUSES : CAMPAIGN_LOG_STATUSES;
  const values = ["", "none", "any", ...statuses];
  return values.map((value) => ({
    href: buyersHref({ ...filters, [key]: value, page: 1 }),
    label: value === "" ? "All buyers" : value === "none" || value === "any" ? logFilterSummary(kind, value) : `Latest: ${logFilterSummary(kind, value)}`,
    active: filters[key] === value,
  }));
}

/** The choices of each filter, shared by the chips above the list and the column headings. */
const COUNTRY_FILTER_HINT = "Tick several countries to see buyers in any of them.";

function countryOptions(filters: BuyerFilters): FilterOption[] {
  // Ticking a country (or All Africa) adds it to the others; the city is reset, as it may not be in them.
  return [
    { href: buyersHref({ ...filters, country: [], city: "", page: 1 }), label: "All countries", active: filters.country.length === 0 },
    { href: buyersHref({ ...filters, country: toggleAllAfrica(filters.country), city: "", page: 1 }), label: "All Africa", active: hasAllAfrica(filters.country) },
    ...BUYER_COUNTRIES.map((country) => ({
      href: buyersHref({ ...filters, country: toggleBuyerCountry(filters.country, country), city: "", page: 1 }),
      label: countryName(country),
      active: filters.country.includes(country),
    })),
  ];
}

function typeOptions(filters: BuyerFilters, types: readonly BuyerTypeRow[]): FilterOption[] {
  return [
    { href: buyersHref({ ...filters, type: "", page: 1 }), label: "All types", active: filters.type === "" },
    ...types.map((type) => ({
      href: buyersHref({ ...filters, type: type.id, page: 1 }),
      label: type.name,
      active: filters.type === type.id,
    })),
    { href: buyersHref({ ...filters, type: "none", page: 1 }), label: "No type set", active: filters.type === "none" },
  ];
}

const PRIORITY_FILTER_LABELS: Record<PriorityFilter, string> = { "": "All priorities", ...BUYER_PRIORITY_LABELS, none: "No priority set" };

function priorityOptions(filters: BuyerFilters): FilterOption[] {
  return (["", ...BUYER_PRIORITIES, "none"] as PriorityFilter[]).map((priority) => ({
    href: buyersHref({ ...filters, priority, page: 1 }),
    label: PRIORITY_FILTER_LABELS[priority],
    active: filters.priority === priority,
  }));
}

function statusOptions(filters: BuyerFilters): FilterOption[] {
  return [
    { href: buyersHref({ ...filters, status: null, page: 1 }), label: "All statuses", active: filters.status === null },
    ...BUYER_STATUSES.map((status) => ({
      href: buyersHref({ ...filters, status, page: 1 }),
      label: BUYER_STATUS_LABELS[status],
      active: filters.status === status,
    })),
  ];
}

function scamOptions(filters: BuyerFilters): FilterOption[] {
  return (["", ...SCAM_FILTERS] as ScamFilter[]).map((scam) => ({
    href: buyersHref({ ...filters, scam, page: 1 }),
    label: SCAM_FILTER_LABELS[scam],
    active: filters.scam === scam,
  }));
}

function mapsOptions(filters: BuyerFilters): FilterOption[] {
  return (["", ...MAPS_FILTERS] as MapsFilter[]).map((maps) => ({
    href: buyersHref({ ...filters, maps, page: 1 }),
    label: MAPS_FILTER_LABELS[maps],
    active: filters.maps === maps,
  }));
}

/** The Sort menu: every column, each way round. A new sort starts again at page 1. */
function sortOptions(filters: BuyerFilters): FilterOption[] {
  return BUYER_SORTS.flatMap((sort) =>
    (["asc", "desc"] as const).map((dir) => ({
      href: buyersHref({ ...filters, sort, dir, page: 1 }),
      label: sortLabel(sort, dir),
      active: filters.sort === sort && filters.dir === dir,
    })),
  );
}

/**
 * A column heading: its name is a link that sorts the list by it (tap again for the other way
 * round), with an arrow showing the current order, and a small funnel that filters by it.
 */
function SortHeading({ filters, column, className, filter }: { filters: BuyerFilters; column: BuyerSort; className: string; filter: ReactNode }) {
  const active = filters.sort === column;
  const next = headingSort(filters, column);
  const name = BUYER_SORT_LABELS[column].column;
  return (
    <th scope="col" className={className} aria-sort={active ? (filters.dir === "asc" ? "ascending" : "descending") : undefined}>
      <div className="flex items-center gap-1">
        <Link
          href={buyersHref({ ...filters, ...next, page: 1 })}
          scroll={false}
          aria-current={active ? "true" : undefined}
          aria-label={`${name}: sort by ${sortLabel(next.sort, next.dir).replace(`${name}, `, "")}`}
          className="heading-sort"
        >
          {name}
          <SortArrow state={active ? filters.dir : null} />
        </Link>
        {filter}
      </div>
    </th>
  );
}

function SortArrow({ state }: { state: "asc" | "desc" | null }) {
  if (state === null) {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4 text-slate-400" fill="currentColor">
        <path d="M10 3.5a.75.75 0 0 1 .55.24l3 3.25a.75.75 0 1 1-1.1 1.02L10 5.35 7.55 8a.75.75 0 1 1-1.1-1.02l3-3.25A.75.75 0 0 1 10 3.5Zm-3.53 8.47a.75.75 0 0 1 1.06.04L10 14.65 12.45 12a.75.75 0 1 1 1.1 1.02l-3 3.25a.75.75 0 0 1-1.1 0l-3-3.25a.75.75 0 0 1 .02-1.05Z" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className={`size-4 ${state === "desc" ? "rotate-180" : ""}`} fill="currentColor">
      <path d="M10 4a.75.75 0 0 1 .53.22l4.25 4.25a.75.75 0 0 1-1.06 1.06l-2.97-2.97V15.25a.75.75 0 0 1-1.5 0V6.56L6.28 9.53a.75.75 0 0 1-1.06-1.06l4.25-4.25A.75.75 0 0 1 10 4Z" />
    </svg>
  );
}

/** What the Campaign filter button says: "All", "No campaign yet", or the campaign's name. */
function campaignSummary(campaign: string, options: readonly { id: string; name: string }[]): string {
  if (campaign === "") return "All";
  if (campaign === "none") return "No campaign yet";
  if (campaign === "any") return "Got a campaign";
  return options.find((option) => option.id === campaign)?.name ?? "One campaign";
}

export default async function BuyersPage({ searchParams }: Props) {
  const { supabase, access } = await requireAdmin("buyers", "view");
  const params = await searchParams;
  // No list code here (Akshay, 2026-12-10): only the Excel/PDF downloads need an emailed code.
  const filters = openingBuyerFilters(params, access.countries);

  // The City filter offers the cities of the chosen country (or of every buyer). A failed lookup
  // only leaves the filter with "All cities".
  let cityQuery = supabase.from("wholesale_buyers").select("city").neq("city", "");
  if (filters.country.length > 0) cityQuery = cityQuery.in("country", filters.country);
  const cityRows = await cityQuery;
  if (cityRows.error) console.error("Could not load the buyer cities", cityRows.error);
  const cities = distinctCities((cityRows.data ?? []) as { city: string }[]);

  // The Type filter offers each type from Admin > Buyer types. A failed lookup only leaves it with "All types".
  const typeRows = await supabase.from("buyer_types").select("id, name, sort_order").order("sort_order").order("name");
  if (typeRows.error) console.error("Could not load the buyer types", typeRows.error);
  const types = (typeRows.data ?? []) as BuyerTypeRow[];

  // The Emails filter offers each campaign that has been sent.
  const campaignOptions = await sentCampaignOptions(supabase);

  // The Campaign filter needs the ids of buyers a campaign reached.
  const filterIds = await loadBuyerFilterIds(supabase, filters);

  // Sorted by company: the database sorts and pages. Any other column: every matching buyer's id
  // comes back in that column's order (see buyer-sort.ts) and one page of them is loaded.
  const ordered = filters.sort === "company" ? null : await sortedBuyerIds(supabase, filters, filterIds);

  // Counted first, so a page past the end can be pulled back to the last page.
  let total: number;
  if (ordered) {
    total = ordered.length;
  } else {
    const counted = await applyBuyerFilters(supabase.from("wholesale_buyers").select("id", { count: "exact", head: true }), filters, filterIds);
    if (counted.error) throw new Error(`Could not count buyers: ${counted.error.message}`);
    total = counted.count ?? 0;
  }

  const page = clampPage(filters.page, total);
  const pages = pageCount(total);
  const { from, to } = rangeForPage(page);

  let rows: BuyerListRow[];
  if (ordered) {
    const pageIds = ordered.slice(from, to + 1);
    if (pageIds.length === 0) {
      rows = [];
    } else {
      const listed = await supabase.from("wholesale_buyers").select(LIST_COLUMNS).in("id", pageIds);
      if (listed.error) throw new Error(`Could not load buyers: ${listed.error.message}`);
      const byId = new Map(((listed.data ?? []) as unknown as BuyerListRow[]).map((row) => [row.id, row]));
      rows = pageIds.flatMap((id) => byId.get(id) ?? []);
    }
  } else {
    // By company name; the id breaks ties so a buyer never moves between pages.
    const listQuery = applyBuyerFilters(
      supabase.from("wholesale_buyers").select(LIST_COLUMNS).order("company", { ascending: filters.dir === "asc" }).order("id").range(from, to),
      filters,
      filterIds,
    );
    const listed = await listQuery;
    if (listed.error) throw new Error(`Could not load buyers: ${listed.error.message}`);
    rows = (listed.data ?? []) as unknown as BuyerListRow[];
  }

  const anyFilter = filters.country.length > 0 || filters.city !== "" || filters.status !== null || filters.q !== "" || filters.campaign !== "" || filters.has.length > 0 || filters.emailLog !== "" || filters.callLog !== "" || filters.campaignLog !== "" || filters.scam !== "" || filters.maps !== "" || filters.type !== "" || filters.priority !== "";
  // How many of the filters behind "More filters" are on.
  const moreOn = [filters.type, filters.priority, filters.emailLog, filters.campaignLog, filters.campaign, filters.scam, filters.maps].filter((value) => value !== "").length;
  const sorted = { sort: filters.sort, dir: filters.dir };

  const countryValue = buyerCountryLabel(filters.country, countryName);
  const typeValue = filters.type === "" ? "All" : filters.type === "none" ? "No type" : (types.find((type) => type.id === filters.type)?.name ?? "One type");
  const priorityValue = filters.priority === "" ? "All" : PRIORITY_FILTER_LABELS[filters.priority];
  const statusValue = filters.status ? BUYER_STATUS_LABELS[filters.status] : "All";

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
        clearHref={anyFilter ? buyersHref(sorted) : null}
        filters={
          <>
            <FilterMenu
              label="Sort"
              groupLabel="Sort the list"
              value={sortLabel(filters.sort, filters.dir)}
              narrowed={false}
              options={sortOptions(filters)}
            />
            <FilterMenu label="Country" groupLabel="Filter by country" multi hint={COUNTRY_FILTER_HINT} value={countryValue} narrowed={filters.country.length > 0} options={countryOptions(filters)} />
            <FilterMenu label="Company status" groupLabel="Filter by company status" value={statusValue} narrowed={filters.status !== null} options={statusOptions(filters)} />
            <FilterMenu
              label="Call log"
              groupLabel="Filter by call log"
              value={logFilterSummary("call", filters.callLog)}
              narrowed={filters.callLog !== ""}
              options={logFilterOptions("call", filters, "callLog")}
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
          </>
        }
        more={{
          activeCount: moreOn,
          filters: (
            <>
              <FilterMenu label="Type" groupLabel="Filter by type" value={typeValue} narrowed={filters.type !== ""} options={typeOptions(filters, types)} />
              <FilterMenu label="Priority" groupLabel="Filter by priority" value={priorityValue} narrowed={filters.priority !== ""} options={priorityOptions(filters)} />
              <FilterMenu
                label="Email log"
                groupLabel="Filter by email log"
                value={logFilterSummary("email", filters.emailLog)}
                narrowed={filters.emailLog !== ""}
                options={logFilterOptions("email", filters, "emailLog")}
              />
              <FilterMenu
                label="Campaign log"
                groupLabel="Filter by campaign log"
                value={logFilterSummary("campaign", filters.campaignLog)}
                narrowed={filters.campaignLog !== ""}
                options={logFilterOptions("campaign", filters, "campaignLog")}
              />
              <FilterMenu
                label="Campaign"
                groupLabel="Filter by campaign"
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
              <FilterMenu label="Scam" groupLabel="Filter by scam companies" value={SCAM_FILTER_SUMMARY[filters.scam]} narrowed={filters.scam !== ""} options={scamOptions(filters)} />
              <FilterMenu label="Google Maps" groupLabel="Filter by Google Maps link" value={MAPS_FILTER_SUMMARY[filters.maps]} narrowed={filters.maps !== ""} options={mapsOptions(filters)} />
            </>
          ),
        }}
      />

      {rows.length === 0 ? (
        <div className="admin-empty">
          <p>{anyFilter ? "No buyers match these filters." : "There are no buyers yet. Add the first one."}</p>
          {filters.country.length > 0 ? (
            <Link href={buyersHref({ ...filters, country: [], city: "", page: 1 })} className="btn-sm mt-4">
              Look in all countries
            </Link>
          ) : null}
        </div>
      ) : (
        <>
          <ListSummary actions={canView(access, "exports") && <ExportLinks listHref={buyersHref({ ...filters, page: 1 })} total={total} noun="buyers" />}>
            Showing {from + 1}–{from + rows.length} of {total} {total === 1 ? "buyer" : "buyers"}
          </ListSummary>
          <div className="admin-table-wrap">
            <table className="w-full min-w-0 border-collapse text-left">
              <caption className="sr-only">Wholesale buyers, sorted by {sortLabel(filters.sort, filters.dir)}</caption>
              <thead className="border-b border-rule bg-tint">
                <tr>
                  <SortHeading
                    filters={filters}
                    column="company"
                    className={headCell}
                    filter={<FilterMenu compact label="Company" groupLabel="Filter by scam companies" value={SCAM_FILTER_SUMMARY[filters.scam]} narrowed={filters.scam !== ""} options={scamOptions(filters)} />}
                  />
                  <SortHeading
                    filters={filters}
                    column="country"
                    className={`${headCell} hidden sm:table-cell`}
                    filter={<FilterMenu compact label="Country" groupLabel="Filter by country" multi hint={COUNTRY_FILTER_HINT} value={countryValue} narrowed={filters.country.length > 0} options={countryOptions(filters)} />}
                  />
                  <SortHeading
                    filters={filters}
                    column="type"
                    className={`${headCell} hidden md:table-cell`}
                    filter={<FilterMenu compact label="Type" groupLabel="Filter by type" value={typeValue} narrowed={filters.type !== ""} options={typeOptions(filters, types)} />}
                  />
                  <SortHeading
                    filters={filters}
                    column="priority"
                    className={`${headCell} hidden sm:table-cell`}
                    filter={<FilterMenu compact label="Priority" groupLabel="Filter by priority" value={priorityValue} narrowed={filters.priority !== ""} options={priorityOptions(filters)} />}
                  />
                  <SortHeading
                    filters={filters}
                    column="status"
                    className={headCell}
                    filter={<FilterMenu compact label="Status" groupLabel="Filter by company status" value={statusValue} narrowed={filters.status !== null} options={statusOptions(filters)} />}
                  />
                  <th scope="col" className={`${headCell} hidden lg:table-cell`}>
                    <div className="flex items-center gap-1">
                      Google listing
                      <FilterMenu compact label="Google listing" groupLabel="Filter by Google Maps link" value={MAPS_FILTER_SUMMARY[filters.maps]} narrowed={filters.maps !== ""} options={mapsOptions(filters)} />
                    </div>
                  </th>
                  <th scope="col" className={headCell}>
                    <span className="sr-only">Call or message</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule bg-white">
                {rows.map((row) => {
                  const map = googleMapsHref(row.google_maps_url);
                  return (
                    <tr key={row.id} className={row.is_scam ? "bg-red-50" : undefined}>
                      <td className={`${cell} min-w-0 [overflow-wrap:anywhere]`}>
                        {row.is_scam ? (
                          <span className="mr-2 align-middle">
                            <ScamBadge />
                          </span>
                        ) : null}
                        <Link href={`/admin/buyers/${row.id}`} className="font-semibold text-navy underline underline-offset-4 hover:text-navy/80">
                          {row.company}
                        </Link>
                        <span className="mt-1 block text-xs text-mute">{buyerPlace(row, countryName(row.country))}</span>
                        {row.call_back_on ? (
                          <span className="mt-1 block text-xs font-semibold text-violet-800">Call back {formatDateIst(`${row.call_back_on}T12:00:00+05:30`)}</span>
                        ) : null}
                        {/* On narrower screens, where the Google listing column is hidden, its map link sits here. */}
                        {map ? (
                          <a
                            href={map}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`mt-1 inline-block text-xs lg:hidden ${mapLink}`}
                            aria-label={`${row.company} on Google Maps (opens in a new tab)`}
                          >
                            Map
                          </a>
                        ) : null}
                      </td>
                      <td className={`${cell} hidden sm:table-cell`}>{countryName(row.country)}</td>
                      <td className={`${cell} hidden min-w-0 [overflow-wrap:anywhere] md:table-cell`}>
                        {row.buyer_types?.name ?? (row.buyer_type ? null : dash)}
                        {row.buyer_type ? <span className={`block ${row.buyer_types ? "mt-1 text-xs text-mute" : ""}`}>{row.buyer_type}</span> : null}
                      </td>
                      <td className={`${cell} hidden sm:table-cell`}>{row.priority ? BUYER_PRIORITY_LABELS[row.priority] : dash}</td>
                      <td className={cell}>
                        <div className="flex flex-col items-start gap-1.5">
                          <BuyerStatusBadge status={row.status} />
                          <LogStatusBadge kind="email" status={row.email_status} prefix="Email:" plain />
                          <LogStatusBadge kind="call" status={row.call_status} prefix="Call:" plain />
                          <LogStatusBadge kind="campaign" status={row.campaign_status} prefix="Campaign:" plain />
                        </div>
                      </td>
                      <td className={`${cell} hidden min-w-0 lg:table-cell`}>
                        <GoogleListing row={row} />
                      </td>
                      <td className={`${cell} w-px`}>
                        <QuickContact name={row.company} call={telHref(row.mobile) ?? telHref(row.phone)} whatsapp={whatsappHref(companyWhatsapp(row))} />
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
          <p className="text-sm font-semibold text-ink">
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
