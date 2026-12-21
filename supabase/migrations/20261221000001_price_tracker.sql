-- Price tracker (Admin > Price tracker): the rate we can offer for a product today, entered daily,
-- so the latest price is at hand when a buyer asks. One row is one rate: a product and grade, a
-- price per unit in a currency, and the delivery terms, for example
--   PP Biaxial Geogrid BX3030: INR 61 per m² FOB Mundra
--   PP Biaxial Geogrid BX3030: USD 1.15 per m² CIF Khor Fakkan
-- Each day's rates are kept, so the page shows the latest rate, how it moved, and the history.
--
-- A new admin section, "prices", gates it (see 20261210000201_admin_roles.sql): team members see
-- it only when their role or their own levels give it. Quote maker users may read the rates too.

-- The new section -----------------------------------------------------------------------------------

-- Keep in step with ADMIN_SECTIONS in src/lib/admin/access.ts.
create or replace function public.admin_section_valid(p_section text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_section in (
    'inbox', 'analytics', 'exports',
    'buyers', 'buyer_types', 'people', 'campaigns', 'quotes', 'quotations', 'prices',
    'suppliers', 'supplier_quotes', 'purchases', 'ports', 'document_categories',
    'products', 'categories', 'applications', 'certifications', 'projects', 'settings'
  );
$$;

-- Rates ---------------------------------------------------------------------------------------------

create table public.price_rates (
  id uuid primary key default gen_random_uuid(),
  -- The day the rate is for (India time).
  rate_date date not null default ((now() at time zone 'Asia/Kolkata')::date),
  -- The product and grade; their names are copied so a rate still reads right if they change.
  product_id uuid references public.products (id) on delete set null,
  product_name text not null check (length(btrim(product_name)) between 1 and 120),
  spec_model_id uuid references public.spec_models (id) on delete set null,
  grade text not null default '' check (length(grade) <= 60),
  price numeric(14, 4) not null check (price > 0 and price < 100000000),
  currency text not null check (currency in ('INR', 'USD', 'AED', 'CNY', 'EUR')),
  unit text not null default 'sqm' check (unit in ('sqm', 'roll', 'kg', 'ton')),
  incoterm text check (incoterm in ('EXW', 'FOB', 'CFR', 'CIF', 'DAP', 'DDP', 'FOR')),
  -- The named place: a port from Admin > Ports (name copied), or any place typed in.
  port_id uuid references public.ports (id) on delete set null,
  place text not null default '' check (length(place) <= 120),
  notes text not null default '' check (length(notes) <= 500),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index price_rates_date_idx on public.price_rates (rate_date desc, created_at desc);
create index price_rates_product_idx on public.price_rates (product_id, rate_date desc);
create index price_rates_spec_model_idx on public.price_rates (spec_model_id);
create index price_rates_port_idx on public.price_rates (port_id);
create index price_rates_created_by_idx on public.price_rates (created_by);

create trigger set_updated_at before update on public.price_rates
  for each row execute function public.set_updated_at();

revoke all on public.price_rates from anon, authenticated;
grant select, insert, update, delete on public.price_rates to authenticated;
grant all on public.price_rates to service_role;
alter table public.price_rates enable row level security;

create policy "Admins read" on public.price_rates
  for select to authenticated
  using ((select public.admin_can(array['prices', 'quotations']::text[], 1)));
create policy "Admins edit" on public.price_rates
  for all to authenticated
  using ((select public.admin_can(array['prices']::text[], 2)))
  with check ((select public.admin_can(array['prices']::text[], 2)));

-- Khor Fakkan, the UAE port in Akshay's first rate (CIF Khor Fakkan) ---------------------------------

insert into public.ports (name, country, code, role, notes, sort_order)
values ('Khor Fakkan', 'UAE', 'AEKLF', 'discharge', 'Sharjah, on the east coast.', 21)
on conflict (name, country) do nothing;
