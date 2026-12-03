-- Campaigns to suppliers (for example a sourcing inquiry to geogrid and geomembrane makers),
-- alongside the existing campaigns to wholesale buyers.
--
-- email_campaigns.audience: 'buyers' (as before) or 'suppliers'. A supplier campaign goes to the
--   suppliers in supplier_country (as written on the supplier, such as 'India' or 'China'; null
--   for every country) who have an email address and have not opted out. Its country and
--   buyer_statuses are not used.
-- suppliers: an opt-out flag and a private unsubscribe token, like buyers.
-- email_campaign_recipients: a supplier_id for supplier campaigns (buyer_id stays null).
-- buyer_email_log: a supplier_id, and claim_supplier_emails(), so suppliers also get at most one
--   email from us per address in any 24 hours.
-- unsubscribe_buyer(token): also opts out a supplier whose token it is.
-- suppliers.city: for the City filter on Admin > Suppliers.

-- Suppliers: opting out ---------------------------------------------------------------------------

alter table public.suppliers
  add column if not exists email_opt_out boolean not null default false,
  add column if not exists unsubscribed_at timestamptz,
  add column if not exists unsubscribe_token uuid not null default gen_random_uuid();

create unique index if not exists suppliers_unsubscribe_token_key on public.suppliers (unsubscribe_token);

-- Campaigns -------------------------------------------------------------------------------------

alter table public.email_campaigns
  add column if not exists audience text not null default 'buyers' check (audience in ('buyers', 'suppliers')),
  add column if not exists supplier_country text check (supplier_country is null or (supplier_country <> '' and length(supplier_country) <= 60));

alter table public.email_campaign_recipients
  add column if not exists supplier_id uuid references public.suppliers (id) on delete set null;

create unique index if not exists email_campaign_recipients_campaign_supplier_key
  on public.email_campaign_recipients (campaign_id, supplier_id);
create index if not exists email_campaign_recipients_supplier_id_idx on public.email_campaign_recipients (supplier_id);

-- One email a day, for suppliers -----------------------------------------------------------------

alter table public.buyer_email_log
  add column if not exists supplier_id uuid references public.suppliers (id) on delete set null;
create index if not exists buyer_email_log_supplier_idx on public.buyer_email_log (supplier_id, claimed_at desc);

-- Claims each supplier (p_items: [{"supplier_id": "...", "email": "..."}]) that has not had an
-- email, by supplier or by address, in the last 24 hours, and returns the claimed ones with their
-- claim id. Same lock as claim_buyer_emails, so buyer and supplier sends cannot race on an
-- address. finish_buyer_emails() finishes these claims too. Server only.
create function public.claim_supplier_emails(p_items jsonb, p_what text)
returns table (supplier_id uuid, claim_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  item jsonb;
  item_supplier uuid;
  item_email text;
  new_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('public.claim_buyer_emails'));
  for item in select * from jsonb_array_elements(p_items) loop
    item_supplier := (item ->> 'supplier_id')::uuid;
    item_email := lower(trim(item ->> 'email'));
    if item_email is null or item_email = '' then
      continue;
    end if;
    if exists (
      select 1 from public.buyer_email_log l
      where l.claimed_at > now() - interval '24 hours'
        and (l.supplier_id = item_supplier or lower(l.email) = item_email)
    ) then
      continue;
    end if;
    insert into public.buyer_email_log (supplier_id, email, what)
    values (item_supplier, item_email, left(coalesce(p_what, ''), 300))
    returning id into new_id;
    supplier_id := item_supplier;
    claim_id := new_id;
    return next;
  end loop;
end;
$$;

revoke all on function public.claim_supplier_emails(jsonb, text) from public, anon, authenticated;
grant execute on function public.claim_supplier_emails(jsonb, text) to service_role;

-- Unsubscribe: buyers or suppliers ------------------------------------------------------------------

create or replace function public.unsubscribe_buyer(token uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  buyer uuid;
  supplier uuid;
  already boolean;
begin
  select id, email_opt_out into buyer, already from public.wholesale_buyers where unsubscribe_token = token;
  if buyer is not null then
    if not already then
      update public.wholesale_buyers set email_opt_out = true, unsubscribed_at = now() where id = buyer;
      insert into public.wholesale_buyer_notes (buyer_id, body) values (buyer, 'Unsubscribed from campaign emails.');
    end if;
    return true;
  end if;

  select id, email_opt_out into supplier, already from public.suppliers where unsubscribe_token = token;
  if supplier is not null then
    if not already then
      update public.suppliers set email_opt_out = true, unsubscribed_at = now() where id = supplier;
    end if;
    return true;
  end if;

  return false;
end;
$$;
revoke all on function public.unsubscribe_buyer(uuid) from public;
grant execute on function public.unsubscribe_buyer(uuid) to anon, authenticated, service_role;

-- Suppliers: a city of its own, for the City filter on Admin > Suppliers (location keeps the
-- address or area). Filled for existing suppliers by hand.

alter table public.suppliers add column if not exists city text not null default '' check (length(city) <= 100);
create index if not exists suppliers_country_city_idx on public.suppliers (country, city);
