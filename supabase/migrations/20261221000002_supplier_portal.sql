-- Supplier portal (/supplier): suppliers sign in with a code emailed from info@ and keep the prices
-- we can buy their products at up to date. Admin > Suppliers shows each supplier's products, current
-- prices and when they were last updated, with the full history.
--
--  supplier_portal_members  who at a supplier may sign in (one supplier, many people, one login each)
--  supplier_products        the products a supplier offers us, picked by the admin
--  supplier_rates           every price a supplier (or an admin) has entered. Never changed or deleted:
--                           the newest row of a product is its current price, older rows are history.
--  supplier_portal_events   everything else that happened (logins given/removed, sign-ins, products
--                           added/removed), also never changed or deleted.
--
-- Security (same model as the buyer portal, 20261209000001_portal_members.sql):
--  - Supplier people are ordinary auth users, never in public.admins, so every admin table stays
--    closed to them. An admin account's email can never get supplier access (same trigger).
--  - supplier_my_ids() says which suppliers the signed-in user belongs to; members may only read
--    their own suppliers' rows. All their writes go through the server (service role), which checks
--    the membership first.
--  - Sign-in codes reuse public.portal_login_codes; the server hashes them with a different prefix,
--    so a buyer-portal code never works here and the other way round.
--  - Admins: section "suppliers" (view to read, edit to change), and the supplier's country.

-- Who may sign in ----------------------------------------------------------------------------------

create table public.supplier_portal_members (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  -- The person at the supplier (Admin > People), when there is one.
  person_id uuid references public.people (id) on delete set null,
  user_id uuid references auth.users (id) on delete set null,
  email text not null check (email = lower(trim(email)) and email like '%_@_%.__%' and length(email) <= 254),
  name text not null default '' check (length(name) <= 200),
  -- invited: not signed in yet; active: has signed in; removed: access taken away.
  status text not null default 'invited' check (status in ('invited', 'active', 'removed')),
  invited_at timestamptz not null default now(),
  invited_by uuid references auth.users (id) on delete set null,
  last_sign_in_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index supplier_portal_members_supplier_email_key on public.supplier_portal_members (supplier_id, email);
create index supplier_portal_members_user_idx on public.supplier_portal_members (user_id) where status <> 'removed';
create index supplier_portal_members_email_idx on public.supplier_portal_members (email) where status <> 'removed';
create index supplier_portal_members_person_idx on public.supplier_portal_members (person_id);
create index supplier_portal_members_invited_by_idx on public.supplier_portal_members (invited_by);

create trigger supplier_portal_members_updated_at
  before update on public.supplier_portal_members
  for each row execute function public.set_updated_at();

-- An admin account's email may not be given supplier access (the buyer portal's check, same columns).
create trigger supplier_portal_members_not_admin
  before insert or update of email, user_id on public.supplier_portal_members
  for each row execute function public.portal_member_not_admin();

-- The suppliers the signed-in user belongs to.
create function public.supplier_my_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(supplier_id), '{}')
  from public.supplier_portal_members
  where user_id = auth.uid() and status <> 'removed';
$$;
revoke execute on function public.supplier_my_ids() from public, anon;
grant execute on function public.supplier_my_ids() to authenticated, service_role;

-- What a supplier offers -----------------------------------------------------------------------------

create table public.supplier_products (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  -- The catalogue product and grade; names copied so the history still reads right if they change.
  product_id uuid references public.products (id) on delete set null,
  product_name text not null check (length(btrim(product_name)) between 1 and 120),
  spec_model_id uuid references public.spec_models (id) on delete set null,
  grade text not null default '' check (length(grade) <= 60),
  -- A note the supplier sees, for example "5.95 m x 50 m rolls".
  notes text not null default '' check (length(notes) <= 500),
  -- Removed products are kept (with their price history) and can be added back.
  active boolean not null default true,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index supplier_products_key
  on public.supplier_products (supplier_id, product_id, coalesce(spec_model_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index supplier_products_product_idx on public.supplier_products (product_id);
create index supplier_products_spec_model_idx on public.supplier_products (spec_model_id);
create index supplier_products_created_by_idx on public.supplier_products (created_by);

create trigger supplier_products_updated_at
  before update on public.supplier_products
  for each row execute function public.set_updated_at();

-- Prices ------------------------------------------------------------------------------------------------

create table public.supplier_rates (
  id uuid primary key default gen_random_uuid(),
  supplier_product_id uuid not null references public.supplier_products (id) on delete cascade,
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  price numeric(14, 4) not null check (price > 0 and price < 100000000),
  currency text not null check (currency in ('INR', 'USD', 'AED', 'CNY', 'EUR')),
  unit text not null default 'sqm' check (unit in ('sqm', 'roll', 'kg', 'ton')),
  incoterm text check (incoterm in ('EXW', 'FOB', 'CFR', 'CIF', 'DAP', 'DDP', 'FOR')),
  place text not null default '' check (length(place) <= 120),
  min_order text not null default '' check (length(min_order) <= 120),
  lead_time text not null default '' check (length(lead_time) <= 120),
  notes text not null default '' check (length(notes) <= 500),
  -- Who entered it: a supplier's person (member_id) or an admin. The name is copied.
  entered_by uuid references auth.users (id) on delete set null,
  entered_by_kind text not null check (entered_by_kind in ('supplier', 'admin')),
  entered_by_name text not null default '' check (length(entered_by_name) <= 254),
  member_id uuid references public.supplier_portal_members (id) on delete set null,
  created_at timestamptz not null default now()
);
create index supplier_rates_product_idx on public.supplier_rates (supplier_product_id, created_at desc);
create index supplier_rates_supplier_idx on public.supplier_rates (supplier_id, created_at desc);
create index supplier_rates_entered_by_idx on public.supplier_rates (entered_by);
create index supplier_rates_member_idx on public.supplier_rates (member_id);

-- A rate must belong to the supplier of its product.
create function public.supplier_rate_matches_product()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.supplier_products p where p.id = new.supplier_product_id and p.supplier_id = new.supplier_id
  ) then
    raise exception 'The rate''s supplier does not match its product' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger supplier_rates_match_product
  before insert or update on public.supplier_rates
  for each row execute function public.supplier_rate_matches_product();

-- The current price of each supplier product: its newest rate. Row level security of the caller applies.
create view public.supplier_current_rates
with (security_invoker = true)
as
  select distinct on (supplier_product_id) *
  from public.supplier_rates
  order by supplier_product_id, created_at desc, id desc;

-- Everything else that happened -------------------------------------------------------------------------

create table public.supplier_portal_events (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  action text not null check (action in (
    'access_given', 'access_removed', 'access_restored', 'invite_sent', 'signed_in',
    'product_added', 'product_removed', 'product_restored', 'product_note_changed'
  )),
  -- What it was about, in words (the person's email, the product's name, the note...).
  detail text not null default '' check (length(detail) <= 500),
  member_id uuid references public.supplier_portal_members (id) on delete set null,
  supplier_product_id uuid references public.supplier_products (id) on delete set null,
  actor uuid references auth.users (id) on delete set null,
  actor_kind text not null check (actor_kind in ('supplier', 'admin')),
  actor_name text not null default '' check (length(actor_name) <= 254),
  created_at timestamptz not null default now()
);
create index supplier_portal_events_supplier_idx on public.supplier_portal_events (supplier_id, created_at desc);
create index supplier_portal_events_member_idx on public.supplier_portal_events (member_id);
create index supplier_portal_events_product_idx on public.supplier_portal_events (supplier_product_id);
create index supplier_portal_events_actor_idx on public.supplier_portal_events (actor);

-- Access ------------------------------------------------------------------------------------------------

alter table public.supplier_portal_members enable row level security;
alter table public.supplier_products enable row level security;
alter table public.supplier_rates enable row level security;
alter table public.supplier_portal_events enable row level security;

revoke all on public.supplier_portal_members, public.supplier_products, public.supplier_rates,
  public.supplier_portal_events, public.supplier_current_rates from anon, authenticated;
grant select, insert, update, delete on public.supplier_portal_members, public.supplier_products to authenticated;
-- History is only ever added to: nobody but the server may change or delete it.
grant select, insert on public.supplier_rates, public.supplier_portal_events to authenticated;
grant select on public.supplier_current_rates to authenticated;
grant all on public.supplier_portal_members, public.supplier_products, public.supplier_rates,
  public.supplier_portal_events to service_role;
grant select on public.supplier_current_rates to service_role;

-- Admins: section "suppliers", and only suppliers they can see (the suppliers table's own country rule).
create policy "Admins read" on public.supplier_portal_members
  for select to authenticated
  using ((select public.admin_can(array['suppliers']::text[], 1))
    and exists (select 1 from public.suppliers s where s.id = supplier_id));
create policy "Admins edit" on public.supplier_portal_members
  for all to authenticated
  using ((select public.admin_can(array['suppliers']::text[], 2))
    and exists (select 1 from public.suppliers s where s.id = supplier_id))
  with check ((select public.admin_can(array['suppliers']::text[], 2))
    and exists (select 1 from public.suppliers s where s.id = supplier_id));

create policy "Admins read" on public.supplier_products
  for select to authenticated
  using ((select public.admin_can(array['suppliers', 'supplier_quotes']::text[], 1))
    and exists (select 1 from public.suppliers s where s.id = supplier_id));
create policy "Admins edit" on public.supplier_products
  for all to authenticated
  using ((select public.admin_can(array['suppliers']::text[], 2))
    and exists (select 1 from public.suppliers s where s.id = supplier_id))
  with check ((select public.admin_can(array['suppliers']::text[], 2))
    and exists (select 1 from public.suppliers s where s.id = supplier_id));

create policy "Admins read" on public.supplier_rates
  for select to authenticated
  using ((select public.admin_can(array['suppliers', 'supplier_quotes']::text[], 1))
    and exists (select 1 from public.suppliers s where s.id = supplier_id));
create policy "Admins add" on public.supplier_rates
  for insert to authenticated
  with check ((select public.admin_can(array['suppliers']::text[], 2))
    and exists (select 1 from public.suppliers s where s.id = supplier_id)
    and entered_by_kind = 'admin' and entered_by = (select auth.uid()));

create policy "Admins read" on public.supplier_portal_events
  for select to authenticated
  using ((select public.admin_can(array['suppliers']::text[], 1))
    and exists (select 1 from public.suppliers s where s.id = supplier_id));
create policy "Admins add" on public.supplier_portal_events
  for insert to authenticated
  with check ((select public.admin_can(array['suppliers']::text[], 2))
    and exists (select 1 from public.suppliers s where s.id = supplier_id)
    and actor_kind = 'admin' and actor = (select auth.uid()));

-- Supplier people: read their own suppliers' rows.
create policy "Members see their own access" on public.supplier_portal_members
  for select to authenticated
  using (user_id = (select auth.uid()) and status <> 'removed');
create policy "Members see their products" on public.supplier_products
  for select to authenticated
  using (active and supplier_id in (select unnest(public.supplier_my_ids())));
create policy "Members see their prices" on public.supplier_rates
  for select to authenticated
  using (supplier_id in (select unnest(public.supplier_my_ids())));
