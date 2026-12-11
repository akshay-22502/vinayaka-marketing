-- Buyer portal, step 2: company details the buyer keeps up to date, their delivery locations, and the
-- Team page.
--
--  - wholesale_buyers gets legal_name, tax_id (GST / TRN / VAT number) and billing_address. A portal
--    Owner edits them through the server (never by writing wholesale_buyers, which also holds
--    internal fields such as priority and status).
--  - buyer_delivery_locations: ports and sites the buyer wants delivery to, one marked default.
--    Members of the company can read them; the server writes them for an Owner, and admins can do
--    anything. The quote maker picks the default port as the port of discharge.
--  - Members now see every live member of their own companies (for the Team page), not only
--    themselves.

alter table public.wholesale_buyers
  add column legal_name text not null default '' check (length(legal_name) <= 300),
  add column tax_id text not null default '' check (length(tax_id) <= 60),
  add column billing_address text not null default '' check (length(billing_address) <= 1000);

create table public.buyer_delivery_locations (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references public.wholesale_buyers (id) on delete cascade,
  -- port: a sea port (from Admin > Ports); site: a project site or warehouse address.
  kind text not null check (kind in ('port', 'site')),
  port_id uuid references public.ports (id) on delete set null,
  -- A port's name is copied here, so the row still reads right if the port is deleted.
  name text not null check (name <> '' and length(name) <= 200),
  address text not null default '' check (length(address) <= 1000),
  city text not null default '' check (length(city) <= 120),
  country text not null default '' check (length(country) <= 120),
  contact_name text not null default '' check (length(contact_name) <= 200),
  contact_phone text not null default '' check (length(contact_phone) <= 60),
  notes text not null default '' check (length(notes) <= 1000),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint buyer_delivery_locations_port check (kind = 'site' or port_id is not null)
);
create index buyer_delivery_locations_buyer_idx on public.buyer_delivery_locations (buyer_id, is_default desc, created_at);
create unique index buyer_delivery_locations_one_default on public.buyer_delivery_locations (buyer_id) where is_default;

create trigger set_updated_at before update on public.buyer_delivery_locations
  for each row execute function public.set_updated_at();

revoke all on public.buyer_delivery_locations from anon, authenticated;
grant select, insert, update, delete on public.buyer_delivery_locations to authenticated;
grant all on public.buyer_delivery_locations to service_role;

alter table public.buyer_delivery_locations enable row level security;

-- Admin access follows the section and country rules from 20261210000201_admin_roles.sql: read with
-- a view level on Buyers or Quotations (the Quote maker picks the default port), change with an edit
-- level on Buyers, and only for buyers the admin can see.
create policy "Admins read" on public.buyer_delivery_locations
  for select to authenticated
  using ((select public.admin_can(array['buyers', 'quotations']::text[], 1))
    and exists (select 1 from public.wholesale_buyers b where b.id = buyer_id));

create policy "Admins edit" on public.buyer_delivery_locations
  for all to authenticated
  using ((select public.admin_can(array['buyers']::text[], 2))
    and exists (select 1 from public.wholesale_buyers b where b.id = buyer_id))
  with check ((select public.admin_can(array['buyers']::text[], 2))
    and exists (select 1 from public.wholesale_buyers b where b.id = buyer_id));

create policy "Members see their companies' locations" on public.buyer_delivery_locations
  for select to authenticated
  using (buyer_id in (select unnest(public.portal_my_buyer_ids())));

-- Team page: members see the live members of their own companies.
drop policy "Members see their own access" on public.portal_members;
create policy "Members see their companies' members" on public.portal_members
  for select to authenticated
  using (status <> 'removed' and buyer_id in (select unnest(public.portal_my_buyer_ids())));
