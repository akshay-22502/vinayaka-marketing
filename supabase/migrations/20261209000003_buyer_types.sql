-- Buyer types (Trader, Contractor, ...): a list the admin edits in Admin > Buyer types, and
-- each wholesale buyer may have one. The older free-text buyer_type stays as the buyer's
-- description ("Road / civil contractor").

create table public.buyer_types (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name <> ''),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Two types may not share a name, whatever the capitals.
create unique index buyer_types_name_key on public.buyer_types (lower(name));

create trigger set_updated_at before update on public.buyer_types
  for each row execute function public.set_updated_at();

insert into public.buyer_types (name, sort_order) values
  ('Trader', 10),
  ('Contractor', 20);

-- Deleting a type keeps its buyers, without a type.
alter table public.wholesale_buyers
  add column buyer_type_id uuid references public.buyer_types (id) on delete set null;
create index wholesale_buyers_buyer_type_id_idx on public.wholesale_buyers (buyer_type_id);

-- Starting values from the descriptions (Akshay's choice, 2026-12-09): "trader" first, then
-- contractor / EPC. Everything else stays without a type.
update public.wholesale_buyers
  set buyer_type_id = (select id from public.buyer_types where name = 'Trader')
  where buyer_type ilike '%trader%';
update public.wholesale_buyers
  set buyer_type_id = (select id from public.buyer_types where name = 'Contractor')
  where buyer_type_id is null and (buyer_type ilike '%contractor%' or buyer_type ilike '%EPC%');

-- Who may do what: admins only (see 20261019000002_security.sql for the model).
revoke all on public.buyer_types from anon, authenticated;
grant select, insert, update, delete on public.buyer_types to authenticated;
grant all on public.buyer_types to service_role;

alter table public.buyer_types enable row level security;

create policy "Admins have full access" on public.buyer_types
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));
