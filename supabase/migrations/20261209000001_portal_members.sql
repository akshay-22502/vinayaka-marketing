-- Buyer portal, step 1: who may sign in to /portal, and their emailed sign-in codes.
--
-- A portal member is one email address with access to one buyer company (wholesale_buyers), with a
-- role. The admin invites members from the buyer's page; nobody can sign themselves up. A member
-- signs in with a 6-digit code emailed to their address (no password). The server checks the code
-- (verify_portal_login_code) and then opens a Supabase session for the member's auth user.
--
-- Security:
--  - Portal members are ordinary auth users. They are never in public.admins, so is_admin() is false
--    for them and every admin table stays closed to them.
--  - An email that belongs to an admin account can never be a portal member (trigger below), so a
--    portal code can never open an admin account's session.
--  - portal_my_buyer_ids() is the one place that says which companies the signed-in user may see.
--    Later portal policies use it: rows where buyer_id = any(portal_my_buyer_ids()).
--  - Codes and the member list are written only by the server (service role) or an admin.

create table public.portal_members (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references public.wholesale_buyers (id) on delete cascade,
  -- The person at the company this access is for (Admin > People), when there is one.
  person_id uuid references public.people (id) on delete set null,
  -- The auth user that signs in. Made by the server when the member is invited.
  user_id uuid references auth.users (id) on delete set null,
  email text not null check (email = lower(trim(email)) and email like '%_@_%.__%' and length(email) <= 254),
  name text not null default '' check (length(name) <= 200),
  role text not null default 'buyer' check (role in ('owner', 'buyer', 'accounts', 'viewer')),
  -- invited: not signed in yet; active: has signed in; removed: access taken away.
  status text not null default 'invited' check (status in ('invited', 'active', 'removed')),
  invited_at timestamptz not null default now(),
  invited_by uuid references auth.users (id) on delete set null,
  last_sign_in_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index portal_members_buyer_email_key on public.portal_members (buyer_id, email);
create index portal_members_user_idx on public.portal_members (user_id) where status <> 'removed';
create index portal_members_email_idx on public.portal_members (email) where status <> 'removed';

create trigger portal_members_updated_at
  before update on public.portal_members
  for each row execute function public.set_updated_at();

-- An admin account's email may not be given portal access (see the header).
create function public.portal_member_not_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.admins a join auth.users u on u.id = a.user_id
    where lower(u.email) = new.email or a.user_id = new.user_id
  ) then
    raise exception 'This email belongs to an admin account and cannot get portal access'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger portal_members_not_admin
  before insert or update of email, user_id on public.portal_members
  for each row execute function public.portal_member_not_admin();

alter table public.portal_members enable row level security;
revoke all on public.portal_members from anon, authenticated;
grant select, insert, update, delete on public.portal_members to authenticated;
grant all on public.portal_members to service_role;

create policy "Admins have full access" on public.portal_members
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- A member sees their own access rows (later: their colleagues, for the Team page).
create policy "Members see their own access" on public.portal_members
  for select to authenticated
  using (user_id = (select auth.uid()) and status <> 'removed');

-- The companies the signed-in user may see in the portal.
create function public.portal_my_buyer_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(buyer_id), '{}')
  from public.portal_members
  where user_id = auth.uid() and status <> 'removed';
$$;
grant execute on function public.portal_my_buyer_ids() to authenticated;

-- Sign-in codes -----------------------------------------------------------------------------------

create table public.portal_login_codes (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  -- sha256 hex of "<email>:<code>", made by the server. The code itself is never stored.
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index portal_login_codes_email_idx on public.portal_login_codes (email, created_at desc);

-- No policies: only the server (service role) reads or writes codes.
alter table public.portal_login_codes enable row level security;
revoke all on public.portal_login_codes from anon, authenticated;
grant all on public.portal_login_codes to service_role;

-- Stores a new code for an address and retires its older ones. Server only.
create function public.create_portal_login_code(p_email text, p_code_hash text, p_ttl_seconds integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.portal_login_codes set used_at = now() where email = p_email and used_at is null;
  insert into public.portal_login_codes (email, code_hash, expires_at)
  values (p_email, p_code_hash, now() + make_interval(secs => p_ttl_seconds));
  delete from public.portal_login_codes where created_at < now() - interval '7 days';
end;
$$;

-- Checks a typed code against the address's latest one: 'ok', 'wrong', 'too_many' (5 wrong tries)
-- or 'expired'. Server only.
create function public.verify_portal_login_code(p_email text, p_code_hash text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  code public.portal_login_codes;
begin
  select * into code
  from public.portal_login_codes
  where email = p_email and used_at is null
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
    update public.portal_login_codes set attempts = attempts + 1 where id = code.id;
    return case when code.attempts + 1 >= 5 then 'too_many' else 'wrong' end;
  end if;

  update public.portal_login_codes set used_at = now() where id = code.id;
  return 'ok';
end;
$$;

-- The auth user id for an address, or null. Server only (used when inviting).
create function public.portal_auth_user_id(p_email text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from auth.users where lower(email) = lower(trim(p_email)) limit 1;
$$;

revoke execute on function public.create_portal_login_code(text, text, integer) from public, anon, authenticated;
revoke execute on function public.verify_portal_login_code(text, text) from public, anon, authenticated;
revoke execute on function public.portal_auth_user_id(text) from public, anon, authenticated;
revoke execute on function public.portal_member_not_admin() from public, anon, authenticated;
grant execute on function public.create_portal_login_code(text, text, integer) to service_role;
grant execute on function public.verify_portal_login_code(text, text) to service_role;
grant execute on function public.portal_auth_user_id(text) to service_role;
