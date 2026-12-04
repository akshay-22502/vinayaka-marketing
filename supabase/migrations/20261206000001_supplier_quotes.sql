-- Supplier quotations and comparing them. A comparison is one thing we asked suppliers to quote
-- for (for example "HDPE geomembrane 1.5 mm, GRI-GM13, 8 m x 140 m"); each supplier's answer is a
-- quote in it. The admin pages turn every quote into a price per square metre in the comparison's
-- currency, using the exchange rates kept on the comparison, so quotes in rupees, dollars and yuan
-- can be ranked side by side. An accepted quote can start a purchase (see purchases).
-- Admin-only, like suppliers and purchases.

create table public.quote_comparisons (
  id uuid primary key default gen_random_uuid(),
  title text not null check (title <> ''),
  product_id uuid references public.products (id) on delete set null,
  -- What we asked for: thickness, roll size, quantity, delivery point...
  specification text not null default '',
  standard text not null default '',            -- e.g. GRI-GM13
  quantity_sqm numeric(14, 2) check (quantity_sqm > 0),
  -- Quotes are compared in this currency; the rates say how much 1 US dollar is in each currency.
  currency text not null default 'USD' check (currency in ('USD', 'INR', 'AED')),
  usd_inr numeric(14, 6) check (usd_inr > 0),
  usd_cny numeric(14, 6) check (usd_cny > 0),
  usd_aed numeric(14, 6) default 3.6725 check (usd_aed > 0),
  usd_eur numeric(14, 6) check (usd_eur > 0),
  status text not null default 'open' check (status in ('open', 'decided', 'closed')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.supplier_quotes (
  id uuid primary key default gen_random_uuid(),
  comparison_id uuid not null references public.quote_comparisons (id) on delete cascade,
  -- A supplier with quotes cannot be deleted by accident: the quotes are the record of the offer.
  supplier_id uuid not null references public.suppliers (id) on delete restrict,
  status text not null default 'received' check (status in ('received', 'shortlisted', 'accepted', 'rejected')),
  quote_number text not null default '',
  quote_date date,
  valid_until date,
  product_offered text not null default '',     -- what the supplier says they will supply
  currency text not null default 'USD' check (currency in ('USD', 'CNY', 'INR', 'AED', 'EUR')),
  unit_price numeric(14, 4) not null check (unit_price >= 0),
  price_basis text not null default 'sqm' check (price_basis in ('sqm', 'roll', 'kg', 'ton')),
  roll_width_m numeric(8, 3) check (roll_width_m > 0),
  roll_length_m numeric(10, 3) check (roll_length_m > 0),
  weight_gsm numeric(10, 2) check (weight_gsm > 0),   -- grams per square metre, for kg / ton prices
  incoterm text check (incoterm in ('EXW', 'FOB', 'CFR', 'CIF', 'DAP', 'DDP', 'FOR')),
  delivery_place text not null default '',      -- port or place the price is for
  container_type text check (container_type in ('20ft', '40ft', '40ft_hc', 'lcl')),
  rolls_per_container integer check (rolls_per_container > 0),
  -- Our own cost to bring this quote to the same point as the others (freight, insurance,
  -- inland transport), per container, in the quote's currency.
  extra_cost_per_container numeric(14, 2) check (extra_cost_per_container >= 0),
  extra_cost_note text not null default '',
  lead_time_days integer check (lead_time_days between 0 and 1000),
  payment_terms text not null default '',
  minimum_order text not null default '',
  meets_standard text not null default 'unknown' check (meets_standard in ('yes', 'partly', 'no', 'unknown')),
  test_report text not null default 'unknown' check (test_report in ('third_party', 'mill', 'none', 'unknown')),
  notes text not null default '',
  purchase_id uuid references public.purchases (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index supplier_quotes_comparison_id_idx on public.supplier_quotes (comparison_id, created_at);
create index supplier_quotes_supplier_id_idx on public.supplier_quotes (supplier_id);
create index supplier_quotes_purchase_id_idx on public.supplier_quotes (purchase_id);
create index quote_comparisons_product_id_idx on public.quote_comparisons (product_id);

create trigger set_updated_at before update on public.quote_comparisons
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.supplier_quotes
  for each row execute function public.set_updated_at();

-- Who may do what: admins only (see 20261019000002_security.sql for the model).
revoke all on public.quote_comparisons, public.supplier_quotes from anon, authenticated;
grant select, insert, update, delete on public.quote_comparisons, public.supplier_quotes to authenticated;
grant all on public.quote_comparisons, public.supplier_quotes to service_role;

alter table public.quote_comparisons enable row level security;
alter table public.supplier_quotes enable row level security;

create policy "Admins have full access" on public.quote_comparisons
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));
create policy "Admins have full access" on public.supplier_quotes
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- A purchase can now be paid in rupees, dirhams or euros too (a supplier in India, the UAE or
-- Europe) and be "FOR" (Indian terms: delivered to a named place), so any accepted quote can start
-- a purchase. The exchange rate is 1 when the money stays in the same currency.
alter table public.purchases drop constraint purchases_currency_check;
alter table public.purchases add constraint purchases_currency_check check (currency in ('USD', 'CNY', 'INR', 'AED', 'EUR'));
alter table public.purchases drop constraint purchases_incoterm_check;
alter table public.purchases add constraint purchases_incoterm_check check (incoterm in ('EXW', 'FOB', 'CFR', 'CIF', 'DAP', 'DDP', 'FOR'));
