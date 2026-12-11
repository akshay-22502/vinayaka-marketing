-- Four separate logs per buyer, each with its own status:
--   Company log   wholesale_buyer_notes + wholesale_buyers.status (set by hand only from now on)
--   Email log     wholesale_buyer_logs kind 'email' (by hand; emails sent from the buyer page add one)
--   Call log      wholesale_buyer_logs kind 'call'  (by hand; phone or WhatsApp)
--   Campaign log  email_campaign_recipients (automatic: sent, opened, clicked, replied, unsubscribed)
-- Each buyer keeps the latest status of every log on its row (email_status, call_status,
-- campaign_status), kept up to date by triggers, so the buyers list can show and filter them.
--
-- Campaigns get targeting that uses these logs: "follows" another campaign (only buyers who got
-- it), "only new" (buyers who never had a campaign), and "skip replied".
--
-- Then every buyer that is "Contacted" only because a campaign reached them goes back to
-- "Not contacted" (Akshay, 2026-12-09). All statuses are copied to a backup table first.

-- 1. Backup of every buyer's status before this change -------------------------------------------

create table if not exists public.wholesale_buyer_status_backup (
  buyer_id uuid primary key,
  company text not null,
  status text not null,
  backed_up_at timestamptz not null default now()
);
insert into public.wholesale_buyer_status_backup (buyer_id, company, status)
select id, company, status from public.wholesale_buyers
on conflict (buyer_id) do nothing;

revoke all on public.wholesale_buyer_status_backup from anon, authenticated;
grant all on public.wholesale_buyer_status_backup to service_role;
alter table public.wholesale_buyer_status_backup enable row level security;
-- No policy: only the database owner (SQL Editor) and the service role can read it.

-- 2. Email and call logs ---------------------------------------------------------------------------

create table public.wholesale_buyer_logs (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references public.wholesale_buyers (id) on delete cascade,
  kind text not null check (kind in ('email', 'call')),
  status text not null,
  -- Calls: 'phone' or 'whatsapp'. Emails: null.
  channel text check (channel in ('phone', 'whatsapp')),
  body text not null default '' check (char_length(body) <= 5000),
  -- Calls: when to call back. Emails: when to follow up.
  follow_up_on date,
  happened_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check (
    (kind = 'email' and status in ('sent', 'replied', 'no_reply', 'bounced') and channel is null)
    or (kind = 'call' and status in ('answered', 'no_answer', 'call_back', 'wrong_number') and channel is not null)
  )
);
create index wholesale_buyer_logs_buyer_idx on public.wholesale_buyer_logs (buyer_id, kind, happened_at desc);

revoke all on public.wholesale_buyer_logs from anon, authenticated;
grant select, insert, update, delete on public.wholesale_buyer_logs to authenticated;
grant all on public.wholesale_buyer_logs to service_role;
alter table public.wholesale_buyer_logs enable row level security;
create policy "Admins have full access" on public.wholesale_buyer_logs
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- 3. Each log's latest status on the buyer --------------------------------------------------------

alter table public.wholesale_buyers
  add column email_status text check (email_status in ('sent', 'replied', 'no_reply', 'bounced')),
  add column email_logged_at timestamptz,
  add column call_status text check (call_status in ('answered', 'no_answer', 'call_back', 'wrong_number')),
  add column call_logged_at timestamptz,
  add column call_back_on date,
  add column campaign_status text check (campaign_status in ('sent', 'opened', 'clicked', 'replied', 'unsubscribed'));
create index wholesale_buyers_log_statuses_idx on public.wholesale_buyers (email_status, call_status, campaign_status);

alter table public.email_campaign_recipients add column replied_at timestamptz;

-- The newest email and call entries of a buyer, copied onto the buyer.
create function public.refresh_buyer_log_status(p_buyer uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  last_email record;
  last_call record;
begin
  select status, happened_at into last_email from public.wholesale_buyer_logs
   where buyer_id = p_buyer and kind = 'email' order by happened_at desc, created_at desc limit 1;
  select status, happened_at, follow_up_on into last_call from public.wholesale_buyer_logs
   where buyer_id = p_buyer and kind = 'call' order by happened_at desc, created_at desc limit 1;
  update public.wholesale_buyers
     set email_status = last_email.status,
         email_logged_at = last_email.happened_at,
         call_status = last_call.status,
         call_logged_at = last_call.happened_at,
         call_back_on = case when last_call.status = 'call_back' then last_call.follow_up_on end
   where id = p_buyer;
end;
$$;
revoke all on function public.refresh_buyer_log_status(uuid) from public, anon, authenticated;

create function public.on_buyer_log_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' or (tg_op = 'UPDATE' and new.buyer_id is distinct from old.buyer_id) then
    perform public.refresh_buyer_log_status(old.buyer_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then perform public.refresh_buyer_log_status(new.buyer_id); end if;
  return null;
end;
$$;
revoke all on function public.on_buyer_log_change() from public, anon, authenticated;

create trigger refresh_buyer_status after insert or update or delete on public.wholesale_buyer_logs
  for each row execute function public.on_buyer_log_change();

-- How far a buyer got with campaign emails, over every campaign they were sent: unsubscribed,
-- else replied, clicked, opened, sent; null when no campaign reached them.
create function public.buyer_campaign_status(p_buyer uuid, p_opted_out boolean)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not exists (select 1 from public.email_campaign_recipients r where r.buyer_id = p_buyer and r.status = 'sent') then
      case when p_opted_out then 'unsubscribed' end
    when p_opted_out then 'unsubscribed'
    when exists (select 1 from public.email_campaign_recipients r where r.buyer_id = p_buyer and r.status = 'sent' and r.replied_at is not null) then 'replied'
    when exists (select 1 from public.email_campaign_recipients r where r.buyer_id = p_buyer and r.status = 'sent' and r.clicked_at is not null) then 'clicked'
    when exists (select 1 from public.email_campaign_recipients r where r.buyer_id = p_buyer and r.status = 'sent' and r.opened_at is not null) then 'opened'
    else 'sent'
  end;
$$;
revoke all on function public.buyer_campaign_status(uuid, boolean) from public, anon, authenticated;

create function public.on_campaign_recipient_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ids uuid[];
  one uuid;
begin
  ids := array[]::uuid[];
  if tg_op in ('UPDATE', 'DELETE') and old.buyer_id is not null then ids := ids || old.buyer_id; end if;
  if tg_op in ('INSERT', 'UPDATE') and new.buyer_id is not null then ids := ids || new.buyer_id; end if;
  foreach one in array ids loop
    update public.wholesale_buyers b
       set campaign_status = public.buyer_campaign_status(b.id, b.email_opt_out)
     where b.id = one
       and b.campaign_status is distinct from public.buyer_campaign_status(b.id, b.email_opt_out);
  end loop;
  return null;
end;
$$;
revoke all on function public.on_campaign_recipient_change() from public, anon, authenticated;

create trigger refresh_buyer_campaign_status after insert or update or delete on public.email_campaign_recipients
  for each row execute function public.on_campaign_recipient_change();

-- Unsubscribing (or opting back in) changes the campaign status too.
create function public.on_buyer_opt_out_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.campaign_status := public.buyer_campaign_status(new.id, new.email_opt_out);
  return new;
end;
$$;
revoke all on function public.on_buyer_opt_out_change() from public, anon, authenticated;

create trigger refresh_campaign_status_on_opt_out before update of email_opt_out on public.wholesale_buyers
  for each row when (new.email_opt_out is distinct from old.email_opt_out)
  execute function public.on_buyer_opt_out_change();

-- 4. Move logged calls and hand-sent emails out of the company notes ------------------------------

insert into public.wholesale_buyer_logs (buyer_id, kind, status, channel, body, happened_at, created_at)
select buyer_id,
       case when method = 'email' then 'email' else 'call' end,
       case when method = 'email' then 'sent' else 'answered' end,
       case method when 'call' then 'phone' when 'whatsapp' then 'whatsapp' end,
       left(body, 5000), created_at, created_at
from public.wholesale_buyer_notes
where method in ('call', 'whatsapp', 'email');

-- A note that was only "I called them" is now just the call entry.
delete from public.wholesale_buyer_notes where method in ('call', 'whatsapp', 'email') and body = '' and status is null;
update public.wholesale_buyer_notes set method = null where method in ('call', 'whatsapp', 'email');

-- Every buyer's statuses as they are now.
update public.wholesale_buyers b set campaign_status = public.buyer_campaign_status(b.id, b.email_opt_out);
select public.refresh_buyer_log_status(id) from public.wholesale_buyers where id in (select buyer_id from public.wholesale_buyer_logs);

-- 5. Campaign targeting that uses the logs ---------------------------------------------------------

alter table public.email_campaigns
  add column follows_campaign_id uuid references public.email_campaigns (id) on delete set null,
  add column only_new boolean not null default false,
  add column skip_replied boolean not null default true,
  add constraint email_campaigns_not_self_follow check (follows_campaign_id is distinct from id);

-- The follow-up series: each step follows the one before and goes to Not contacted or Contacted
-- buyers (company status), so the reset below does not empty it. Intros go only to buyers who
-- never had a campaign. Matched by name; does nothing where those campaigns do not exist.
update public.email_campaigns c set follows_campaign_id = p.id, buyer_statuses = array['not_contacted', 'contacted']
  from public.email_campaigns p
 where c.audience = 'buyers' and c.status = 'draft' and (c.name, p.name) in (
   ('2. Grade guide (day 4)', '1. Intro with products (day 1)'),
   ('3. How ordering works (day 7)', '2. Grade guide (day 4)'),
   ('4. Quick question (day 10)', '3. How ordering works (day 7)'),
   ('5. Close the file (day 13)', '4. Quick question (day 10)'),
   ('Africa: 2. Grade guide (day 4)', 'Africa: 1. Intro with products (day 1)'),
   ('Africa: 3. How ordering works (day 7)', 'Africa: 2. Grade guide (day 4)'),
   ('Africa: 4. Quick question (day 10)', 'Africa: 3. How ordering works (day 7)'),
   ('Africa: 5. Close the file (day 13)', 'Africa: 4. Quick question (day 10)')
 );
update public.email_campaigns set only_new = true
 where audience = 'buyers' and status = 'draft'
   and name in ('Africa: 1. Intro with products (day 1)', 'India buyers: first intro', 'UAE buyers: first intro');

-- 6. Reset: "Contacted" only because a campaign reached them -> "Not contacted" ------------------------
-- The note keeps the reset in the company log; the campaign email stays in the campaign log.

insert into public.wholesale_buyer_notes (buyer_id, body, status)
select id, 'Status reset from Contacted: campaign emails are now in the Campaign log.', 'not_contacted'
from public.wholesale_buyers where status = 'contacted';
