-- A quotation can now list several products (Admin > Quote maker): each line has its own product,
-- grade, size details, square metres and price per square metre. The currency, tax, terms and
-- shipping stay on the quotation. Quotations made before this keep their single product as their
-- first line. Product name and grade are copied onto the line, like before, so a sent quotation
-- keeps saying what it said. Admin-only, like the quotations.

create table public.sales_quotation_items (
  id uuid primary key default gen_random_uuid(),
  quotation_id uuid not null references public.sales_quotations (id) on delete cascade,
  sort_order int not null default 0,
  product_id uuid references public.products (id) on delete set null,
  product_name text not null check (product_name <> ''),
  spec_model_id uuid references public.spec_models (id) on delete set null,
  grade text not null default '',
  specification text not null default '',
  quantity_sqm numeric(14, 2) not null check (quantity_sqm > 0),
  price_per_sqm numeric(14, 4) not null check (price_per_sqm >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index sales_quotation_items_quotation_idx on public.sales_quotation_items (quotation_id, sort_order);
create index sales_quotation_items_product_id_idx on public.sales_quotation_items (product_id);
create index sales_quotation_items_spec_model_id_idx on public.sales_quotation_items (spec_model_id);

create trigger set_updated_at before update on public.sales_quotation_items
  for each row execute function public.set_updated_at();

revoke all on public.sales_quotation_items from anon, authenticated;
grant select, insert, update, delete on public.sales_quotation_items to authenticated;
grant all on public.sales_quotation_items to service_role;

alter table public.sales_quotation_items enable row level security;

create policy "Admins have full access" on public.sales_quotation_items
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- Existing quotations: their product becomes their first line.
insert into public.sales_quotation_items
  (quotation_id, sort_order, product_id, product_name, spec_model_id, grade, specification, quantity_sqm, price_per_sqm, created_at)
select id, 0, product_id, product_name, spec_model_id, grade, specification, quantity_sqm, price_per_sqm, created_at
from public.sales_quotations;

alter table public.sales_quotations
  drop column product_id,
  drop column product_name,
  drop column spec_model_id,
  drop column grade,
  drop column specification,
  drop column quantity_sqm,
  drop column price_per_sqm;
