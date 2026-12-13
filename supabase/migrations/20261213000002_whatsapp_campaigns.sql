-- WhatsApp campaigns (Akshay, 2026-12-13): a message to the buyers (or suppliers) who have a
-- WhatsApp number. Nothing is sent by the server: the admin page lists each contact with a button
-- that opens WhatsApp on the admin's phone with the message filled in, and the admin taps Send there.
-- Tapping the button records the contact in whatsapp_campaign_recipients, so the list shows who is
-- done and each buyer's Campaign log shows the message.

create table public.whatsapp_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name <> '' and length(name) <= 120),
  audience text not null default 'buyers' check (audience in ('buyers', 'suppliers')),
  -- Buyer campaigns: one buyer country, 'AF' for all of Africa, or null for every country.
  country text check (country is null or country ~ '^[A-Z]{2}$'),
  -- Supplier campaigns: the country as written on the suppliers, or null for every country.
  supplier_country text check (supplier_country is null or (supplier_country <> '' and length(supplier_country) <= 60)),
  buyer_statuses text[] not null default array['not_contacted']::text[] check (
    cardinality(buyer_statuses) > 0
    and buyer_statuses <@ array['not_contacted', 'contacted', 'in_discussion', 'quoted', 'onboarded', 'not_interested']::text[]
  ),
  message text not null check (message <> '' and length(message) <= 3000),
  notes text not null default '' check (length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger whatsapp_campaigns_set_updated_at before update on public.whatsapp_campaigns
  for each row execute function public.set_updated_at();

create table public.whatsapp_campaign_recipients (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.whatsapp_campaigns (id) on delete cascade,
  buyer_id uuid references public.wholesale_buyers (id) on delete cascade,
  supplier_id uuid references public.suppliers (id) on delete cascade,
  company text not null default '' check (length(company) <= 300),
  -- The number WhatsApp was opened for (digits, country code first).
  phone text not null check (phone ~ '^[0-9]{8,15}$'),
  -- The message as it was filled in for this contact.
  message text not null default '' check (length(message) <= 4000),
  sent_by uuid default auth.uid() references auth.users (id) on delete set null,
  sent_at timestamptz not null default now(),
  check ((buyer_id is null) <> (supplier_id is null))
);
create unique index whatsapp_campaign_recipients_buyer_key on public.whatsapp_campaign_recipients (campaign_id, buyer_id) where buyer_id is not null;
create unique index whatsapp_campaign_recipients_supplier_key on public.whatsapp_campaign_recipients (campaign_id, supplier_id) where supplier_id is not null;
create index whatsapp_campaign_recipients_buyer_idx on public.whatsapp_campaign_recipients (buyer_id) where buyer_id is not null;
create index whatsapp_campaign_recipients_supplier_idx on public.whatsapp_campaign_recipients (supplier_id) where supplier_id is not null;

revoke all on public.whatsapp_campaigns, public.whatsapp_campaign_recipients from anon, authenticated;
grant select, insert, update, delete on public.whatsapp_campaigns, public.whatsapp_campaign_recipients to authenticated;
grant all on public.whatsapp_campaigns, public.whatsapp_campaign_recipients to service_role;
alter table public.whatsapp_campaigns enable row level security;
alter table public.whatsapp_campaign_recipients enable row level security;

-- The same section and country rules as email campaigns (20261210000201_admin_roles.sql): the
-- Campaigns section, and a campaign for countries the admin does not have is hidden.
create policy "Admins read" on public.whatsapp_campaigns
  for select to authenticated
  using (
    (select public.admin_can(array['campaigns', 'buyers', 'suppliers']::text[], 1))
    and (
      (select public.admin_countries()) is null
      or (audience = 'buyers' and (coalesce(country, '') in ('', 'AF') or country in (select unnest(public.admin_countries()))))
      or (audience = 'suppliers' and (coalesce(supplier_country, '') = '' or public.country_code(supplier_country) in (select unnest(public.admin_countries()))))
    )
  );
create policy "Admins edit" on public.whatsapp_campaigns
  for all to authenticated
  using (
    (select public.admin_can(array['campaigns']::text[], 2))
    and (
      (select public.admin_countries()) is null
      or (audience = 'buyers' and (coalesce(country, '') in ('', 'AF') or country in (select unnest(public.admin_countries()))))
      or (audience = 'suppliers' and (coalesce(supplier_country, '') = '' or public.country_code(supplier_country) in (select unnest(public.admin_countries()))))
    )
  )
  with check (
    (select public.admin_can(array['campaigns']::text[], 2))
    and (
      (select public.admin_countries()) is null
      or (audience = 'buyers' and (coalesce(country, '') in ('', 'AF') or country in (select unnest(public.admin_countries()))))
      or (audience = 'suppliers' and (coalesce(supplier_country, '') = '' or public.country_code(supplier_country) in (select unnest(public.admin_countries()))))
    )
  );

-- A recipient row is seen only when its buyer or supplier is (their own country rules apply).
create policy "Admins read" on public.whatsapp_campaign_recipients
  for select to authenticated
  using (
    (select public.admin_can(array['campaigns', 'buyers', 'suppliers']::text[], 1))
    and (
      (buyer_id is not null and exists (select 1 from public.wholesale_buyers b where b.id = buyer_id))
      or (supplier_id is not null and exists (select 1 from public.suppliers s where s.id = supplier_id))
    )
  );
create policy "Admins edit" on public.whatsapp_campaign_recipients
  for all to authenticated
  using (
    (select public.admin_can(array['campaigns']::text[], 2))
    and (
      (buyer_id is not null and exists (select 1 from public.wholesale_buyers b where b.id = buyer_id))
      or (supplier_id is not null and exists (select 1 from public.suppliers s where s.id = supplier_id))
    )
  )
  with check (
    (select public.admin_can(array['campaigns']::text[], 2))
    and (
      (buyer_id is not null and exists (select 1 from public.wholesale_buyers b where b.id = buyer_id))
      or (supplier_id is not null and exists (select 1 from public.suppliers s where s.id = supplier_id))
    )
  );
