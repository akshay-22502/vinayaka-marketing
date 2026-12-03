-- Open and click tracking for campaign emails.
--
-- Each email sent by a campaign carries a private tracking token: a tiny invisible image
-- (/api/email/open/<token>) marks it opened when the inbox loads images, and links to our site go
-- through /api/email/click/<token> first, which marks it clicked (and so opened) and then
-- redirects to the page.
--
-- `tracked` says whether the email carried the image and links. Emails sent before this change
-- were not tracked, so they are left out of open and click rates instead of counting as unopened.
--
-- Opens are approximate: Apple Mail loads every image when the email arrives (so it counts as
-- opened even if nobody read it), and some inboxes block images (so a read email can count as
-- unopened). Clicks are a firmer signal, though link scanners at some companies click too.

alter table public.email_campaign_recipients
  add column if not exists tracking_token uuid not null default gen_random_uuid(),
  add column if not exists tracked boolean not null default false,
  add column if not exists open_count integer not null default 0,
  add column if not exists opened_at timestamptz,
  add column if not exists last_opened_at timestamptz,
  add column if not exists click_count integer not null default 0,
  add column if not exists clicked_at timestamptz;

create unique index if not exists email_campaign_recipients_tracking_token_key
  on public.email_campaign_recipients (tracking_token);

-- Called by the open image with the token from the email. Returns whether the token matched a sent
-- email. Security definer because visitors have no access to the recipients table; it can do
-- nothing but count the open.
create or replace function public.record_email_open(token uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  found_id uuid;
begin
  update public.email_campaign_recipients
     set open_count = least(open_count + 1, 1000000),
         opened_at = coalesce(opened_at, now()),
         last_opened_at = now()
   where tracking_token = token and status = 'sent'
  returning id into found_id;
  return found_id is not null;
end;
$$;
revoke all on function public.record_email_open(uuid) from public;
grant execute on function public.record_email_open(uuid) to anon, authenticated, service_role;

-- Called by a tracked link before it redirects. A click also proves the email was opened (the
-- image may have been blocked), so it sets opened_at too.
create or replace function public.record_email_click(token uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  found_id uuid;
begin
  update public.email_campaign_recipients
     set click_count = least(click_count + 1, 1000000),
         clicked_at = coalesce(clicked_at, now()),
         opened_at = coalesce(opened_at, now())
   where tracking_token = token and status = 'sent'
  returning id into found_id;
  return found_id is not null;
end;
$$;
revoke all on function public.record_email_click(uuid) from public;
grant execute on function public.record_email_click(uuid) to anon, authenticated, service_role;
