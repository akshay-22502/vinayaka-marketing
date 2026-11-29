-- Admin security: an emailed sign-in code after the password, at most one email per buyer a day,
-- and rate limits.
--
-- 1. Sign-in codes. After the password, the server emails a 6-digit code to one fixed address
--    (admin_security.login_code_email) and the admin types it in. Until then the session is not
--    an admin session anywhere: is_admin(), which every admin policy uses, now also needs the
--    session (the session_id in the JWT) to be listed in admin_verified_sessions. So someone with
--    the password alone cannot use the admin pages or the database API either.
--    The codes are off until admin_security.login_code_required is set to true.
--
--    If the code emails ever stop arriving, turn the codes off in the Supabase SQL Editor with
--      update public.admin_security set login_code_required = false;
--    and sign in with the password alone; set it back to true afterwards.
--
-- 2. One email a day per buyer. Every campaign or single email to a buyer first claims the buyer
--    here (claim_buyer_emails); a buyer, or an email address, that already had an email in the
--    last 24 hours is skipped. Only the server (service role) can claim or clear claims, so not
--    even an admin session can reset the count.
--
-- 3. Rate limits. rate_limit_hit() counts hits per key in a fixed window, for the server.

-- Settings ---------------------------------------------------------------------------------------

create table public.admin_security (
  id boolean primary key default true check (id),
  login_code_required boolean not null default false,
  -- Where sign-in codes go. Kept here, not in the code, so the address is not in the public repo.
  login_code_email text not null default '',
  updated_at timestamptz not null default now(),
  constraint admin_security_email_when_required check (not login_code_required or login_code_email like '%_@_%')
);
insert into public.admin_security default values;

-- Codes and verified sessions ----------------------------------------------------------------------

create table public.admin_login_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid not null,
  -- sha256 hex of "<session_id>:<code>", made by the server. The code itself is never stored.
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index admin_login_codes_session_idx on public.admin_login_codes (session_id, created_at desc);

create table public.admin_verified_sessions (
  session_id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  verified_at timestamptz not null default now(),
  expires_at timestamptz not null
);

-- is_admin() -----------------------------------------------------------------------------------

-- Whether the caller's account is in public.admins, whatever the state of its session. Used only
-- to tell "needs the code" apart from "not an admin at all"; never for access.
create function public.is_admin_account()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- An admin account, and (when codes are on) a session that entered the emailed code, has not
-- passed its verified time and has not been signed out.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
    and (
      not coalesce((select login_code_required from public.admin_security where id), false)
      or exists (
        select 1
        from public.admin_verified_sessions v
        join auth.sessions s on s.id = v.session_id and s.user_id = v.user_id
        where v.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid
          and v.user_id = auth.uid()
          and v.expires_at > now()
      )
    );
$$;

-- Stores a new code for a session and retires the session's older ones. Server only.
create function public.create_admin_login_code(p_user_id uuid, p_session_id uuid, p_code_hash text, p_ttl_seconds integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.admin_login_codes set used_at = now() where session_id = p_session_id and used_at is null;
  insert into public.admin_login_codes (user_id, session_id, code_hash, expires_at)
  values (p_user_id, p_session_id, p_code_hash, now() + make_interval(secs => p_ttl_seconds));
  delete from public.admin_login_codes where created_at < now() - interval '7 days';
  delete from public.admin_verified_sessions where expires_at < now() - interval '7 days';
end;
$$;

-- Checks a typed code against the session's latest one. Returns 'ok' (the session is now
-- verified for p_session_hours), 'wrong', 'too_many' (5 wrong tries: ask for a new code) or
-- 'expired' (no live code). Server only.
create function public.verify_admin_login_code(p_user_id uuid, p_session_id uuid, p_code_hash text, p_session_hours integer)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  code public.admin_login_codes;
begin
  select * into code
  from public.admin_login_codes
  where session_id = p_session_id and user_id = p_user_id and used_at is null
  order by created_at desc
  limit 1
  for update;

  if code.id is null or code.expires_at <= now() then
    return 'expired';
  end if;
  if code.attempts >= 5 then
    return 'too_many';
  end if;
  if code.code_hash <> p_code_hash then
    update public.admin_login_codes set attempts = attempts + 1 where id = code.id;
    return case when code.attempts + 1 >= 5 then 'too_many' else 'wrong' end;
  end if;

  update public.admin_login_codes set used_at = now() where id = code.id;
  insert into public.admin_verified_sessions (session_id, user_id, expires_at)
  values (p_session_id, p_user_id, now() + make_interval(hours => p_session_hours))
  on conflict (session_id) do update set verified_at = now(), expires_at = excluded.expires_at, user_id = excluded.user_id;
  return 'ok';
end;
$$;

-- One email a day per buyer ----------------------------------------------------------------------

create table public.buyer_email_log (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid references public.wholesale_buyers (id) on delete set null,
  email text not null,
  -- 'sending' while the email is going out, then 'sent'. A failed email's claim is deleted.
  status text not null default 'sending' check (status in ('sending', 'sent')),
  what text not null default '',
  claimed_at timestamptz not null default now()
);
create index buyer_email_log_buyer_idx on public.buyer_email_log (buyer_id, claimed_at desc);
create index buyer_email_log_email_idx on public.buyer_email_log (lower(email), claimed_at desc);

-- Emails already sent count: the campaign emails sent so far.
insert into public.buyer_email_log (buyer_id, email, status, what, claimed_at)
select r.buyer_id, r.email, 'sent', 'Campaign: ' || c.name, r.sent_at
from public.email_campaign_recipients r
join public.email_campaigns c on c.id = r.campaign_id
where r.status = 'sent';

-- Claims each buyer (p_items: [{"buyer_id": "...", "email": "..."}]) that has not had an email,
-- by buyer or by address, in the last 24 hours, and returns the claimed ones with their claim id.
-- The others are skipped. One claim at a time (advisory lock), so two sends running together
-- cannot both reach a buyer. Server only.
create function public.claim_buyer_emails(p_items jsonb, p_what text)
returns table (buyer_id uuid, claim_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  item jsonb;
  item_buyer uuid;
  item_email text;
  new_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('public.claim_buyer_emails'));
  for item in select * from jsonb_array_elements(p_items) loop
    item_buyer := (item ->> 'buyer_id')::uuid;
    item_email := lower(trim(item ->> 'email'));
    if item_email is null or item_email = '' then
      continue;
    end if;
    if exists (
      select 1 from public.buyer_email_log l
      where l.claimed_at > now() - interval '24 hours'
        and (l.buyer_id = item_buyer or lower(l.email) = item_email)
    ) then
      continue;
    end if;
    insert into public.buyer_email_log (buyer_id, email, what)
    values (item_buyer, item_email, left(coalesce(p_what, ''), 300))
    returning id into new_id;
    buyer_id := item_buyer;
    claim_id := new_id;
    return next;
  end loop;
end;
$$;

-- After sending: marks the sent claims, and deletes the claims of emails that failed, so those
-- buyers can be tried again. Server only.
create function public.finish_buyer_emails(p_sent uuid[], p_failed uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  update public.buyer_email_log set status = 'sent' where id = any(p_sent) and status = 'sending';
  delete from public.buyer_email_log where id = any(p_failed) and status = 'sending';
$$;

-- Rate limits ------------------------------------------------------------------------------------

create table public.rate_limits (
  key text primary key,
  window_start timestamptz not null,
  hits integer not null
);

-- Counts one hit for p_key and returns whether it is within p_max hits in the current window of
-- p_window_seconds (the window starts at the first hit). Server only.
create function public.rate_limit_hit(p_key text, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  insert into public.rate_limits as r (key, window_start, hits)
  values (left(p_key, 200), now(), 1)
  on conflict (key) do update set
    hits = case when r.window_start <= now() - make_interval(secs => p_window_seconds) then 1 else r.hits + 1 end,
    window_start = case when r.window_start <= now() - make_interval(secs => p_window_seconds) then now() else r.window_start end
  returning hits into n;
  if random() < 0.02 then
    delete from public.rate_limits where window_start < now() - interval '2 days';
  end if;
  return n <= p_max;
end;
$$;

-- Access -----------------------------------------------------------------------------------------

-- No API role may touch these tables; only the server's service role and the functions above.
revoke all on public.admin_security, public.admin_login_codes, public.admin_verified_sessions,
  public.buyer_email_log, public.rate_limits from anon, authenticated;
grant all on public.admin_security, public.admin_login_codes, public.admin_verified_sessions,
  public.buyer_email_log, public.rate_limits to service_role;
alter table public.admin_security enable row level security;
alter table public.admin_login_codes enable row level security;
alter table public.admin_verified_sessions enable row level security;
alter table public.buyer_email_log enable row level security;
alter table public.rate_limits enable row level security;

-- Admins may read who was emailed when.
grant select on public.buyer_email_log to authenticated;
create policy "Admins can read" on public.buyer_email_log
  for select to authenticated
  using ((select public.is_admin()));

revoke all on function public.is_admin_account() from public;
grant execute on function public.is_admin_account() to authenticated, service_role;

revoke all on function public.create_admin_login_code(uuid, uuid, text, integer) from public, anon, authenticated;
revoke all on function public.verify_admin_login_code(uuid, uuid, text, integer) from public, anon, authenticated;
revoke all on function public.claim_buyer_emails(jsonb, text) from public, anon, authenticated;
revoke all on function public.finish_buyer_emails(uuid[], uuid[]) from public, anon, authenticated;
revoke all on function public.rate_limit_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.create_admin_login_code(uuid, uuid, text, integer) to service_role;
grant execute on function public.verify_admin_login_code(uuid, uuid, text, integer) to service_role;
grant execute on function public.claim_buyer_emails(jsonb, text) to service_role;
grant execute on function public.finish_buyer_emails(uuid[], uuid[]) to service_role;
grant execute on function public.rate_limit_hit(text, integer, integer) to service_role;
