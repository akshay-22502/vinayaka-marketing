-- Quotations we send to buyers (Admin > Quote maker). One quotation is one product (with an
-- optional grade) for one company: quantity in square metres, price per square metre, payment
-- terms, and the rest of the terms. The admin page downloads it as a PDF with the product's
-- description and applications from the catalogue.
--
-- The company and product are copied onto the quotation (company, contact, product name, grade),
-- so a quotation that was sent keeps saying what it said even if the buyer or product is changed
-- or deleted later. buyer_id and product_id are only links back. Admin-only, like the buyers.

create table public.sales_quotations (
  id uuid primary key default gen_random_uuid(),
  -- TTB-QT-YYMMDD-NN, given by the trigger below when left empty.
  quote_number text not null unique check (quote_number <> ''),
  quote_date date not null default (now() at time zone 'Asia/Kolkata')::date,
  valid_until date,
  status text not null default 'draft' check (status in ('draft', 'sent', 'accepted', 'lost')),

  buyer_id uuid references public.wholesale_buyers (id) on delete set null,
  company text not null check (company <> ''),
  contact_person text not null default '',
  email text not null default '',
  phone text not null default '',
  address text not null default '',

  product_id uuid references public.products (id) on delete set null,
  product_name text not null check (product_name <> ''),
  spec_model_id uuid references public.spec_models (id) on delete set null,
  grade text not null default '',               -- the grade's code when the quotation was saved
  specification text not null default '',       -- size, roll size, colour... as the buyer asked

  currency text not null default 'INR' check (currency in ('INR', 'USD', 'AED')),
  quantity_sqm numeric(14, 2) not null check (quantity_sqm > 0),
  price_per_sqm numeric(14, 4) not null check (price_per_sqm >= 0),
  tax_percent numeric(5, 2) check (tax_percent >= 0 and tax_percent <= 100),  -- GST (rupees) or VAT, when shown

  payment_terms text not null check (payment_terms <> ''),
  -- Shipping: the Incoterm, and the ports from Admin > Ports (copied as text, like the product).
  incoterm text check (incoterm in ('EXW', 'FOB', 'CFR', 'CIF', 'DAP', 'DDP', 'FOR')),
  port_of_loading_id uuid references public.ports (id) on delete set null,
  port_of_loading text not null default '',     -- e.g. "Mundra, India"
  port_of_discharge_id uuid references public.ports (id) on delete set null,
  port_of_discharge text not null default '',   -- e.g. "Mombasa, Kenya"
  delivery_terms text not null default '',      -- anything else, e.g. "Delivered to site"
  production_time text not null default '',     -- e.g. "15-20 days after advance payment"
  delivery_time text not null default '',       -- e.g. "18-22 days by sea"
  terms text not null default '',               -- the numbered terms printed on the PDF
  notes text not null default '',               -- private notes, never printed

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index sales_quotations_created_at_idx on public.sales_quotations (created_at desc);
create index sales_quotations_buyer_id_idx on public.sales_quotations (buyer_id);
create index sales_quotations_product_id_idx on public.sales_quotations (product_id);
create index sales_quotations_spec_model_id_idx on public.sales_quotations (spec_model_id);
create index sales_quotations_port_of_loading_id_idx on public.sales_quotations (port_of_loading_id);
create index sales_quotations_port_of_discharge_id_idx on public.sales_quotations (port_of_discharge_id);

-- The next number for the quotation's date: TTB-QT-261207-01, -02, ... A quotation keeps its
-- number when its date is changed later.
create function public.set_sales_quotation_number()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  prefix text;
  next_seq int;
begin
  if new.quote_number is null or new.quote_number = '' then
    prefix := 'TTB-QT-' || to_char(new.quote_date, 'YYMMDD') || '-';
    -- One admin makes quotations, so two at the same moment are unlikely; the unique constraint
    -- turns that rare case into an error to retry instead of a duplicate number.
    select coalesce(max(substring(q.quote_number from length(prefix) + 1)::int), 0) + 1
      into next_seq
      from public.sales_quotations q
     where q.quote_number like prefix || '%'
       and substring(q.quote_number from length(prefix) + 1) ~ '^\d+$';
    new.quote_number := prefix || lpad(next_seq::text, 2, '0');
  end if;
  return new;
end;
$$;
revoke execute on function public.set_sales_quotation_number() from public, anon, authenticated;

create trigger set_quote_number before insert on public.sales_quotations
  for each row execute function public.set_sales_quotation_number();
create trigger set_updated_at before update on public.sales_quotations
  for each row execute function public.set_updated_at();

-- Who may do what: admins only (see 20261019000002_security.sql for the model).
revoke all on public.sales_quotations from anon, authenticated;
grant select, insert, update, delete on public.sales_quotations to authenticated;
grant all on public.sales_quotations to service_role;

alter table public.sales_quotations enable row level security;

create policy "Admins have full access" on public.sales_quotations
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));
