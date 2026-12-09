-- A fresh emailed code before any data export (Admin > Buyers / Suppliers, Excel or PDF).
--
-- Works like the sign-in code (20261201000001): the server emails a 6-digit code to
-- admin_security.login_code_email, stores only a hash bound to the Supabase session, and the
-- admin types it in. A right code unlocks exports for that one session for a few minutes
-- (admin_export_unlocks). The export routes ask admin_export_unlocked() before making a file.
--
-- Export codes follow the same switch as sign-in codes: while login_code_required is false
-- (only ever during a lockout recovery), exports need no code either.

create table public.admin_export_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid not null,
  -- sha256 hex of "export:<session_id>:<code>", made by the server. The code itself is never stored.
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index admin_export_codes_session_idx on public.admin_export_codes (session_id, created_at desc);

create table public.admin_export_unlocks (
  session_id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  unlocked_at timestamptz not null default now(),
  expires_at timestamptz not null
);

-- Stores a new export code for a session and retires the session's older ones. Server only.
create function public.create_admin_export_code(p_user_id uuid, p_session_id uuid, p_code_hash text, p_ttl_seconds integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.admin_export_codes set used_at = now() where session_id = p_session_id and used_at is null;
  insert into public.admin_export_codes (user_id, session_id, code_hash, expires_at)
  values (p_user_id, p_session_id, p_code_hash, now() + make_interval(secs => p_ttl_seconds));
  delete from public.admin_export_codes where created_at < now() - interval '7 days';
  delete from public.admin_export_unlocks where expires_at < now() - interval '7 days';
end;
$$;

-- Checks a typed export code against the session's latest one. Returns 'ok' (exports are unlocked
-- for this session for p_unlock_minutes), 'wrong', 'too_many' (5 wrong tries: ask for a new
-- code) or 'expired' (no live code). Server only.
create function public.verify_admin_export_code(p_user_id uuid, p_session_id uuid, p_code_hash text, p_unlock_minutes integer)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  code public.admin_export_codes;
begin
  select * into code
  from public.admin_export_codes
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
    update public.admin_export_codes set attempts = attempts + 1 where id = code.id;
    return case when code.attempts + 1 >= 5 then 'too_many' else 'wrong' end;
  end if;

  update public.admin_export_codes set used_at = now() where id = code.id;
  insert into public.admin_export_unlocks (session_id, user_id, expires_at)
  values (p_session_id, p_user_id, now() + make_interval(mins => p_unlock_minutes))
  on conflict (session_id) do update set unlocked_at = now(), expires_at = excluded.expires_at, user_id = excluded.user_id;
  return 'ok';
end;
$$;

-- Whether this session may download data now: codes are off, or it typed an export code in the
-- last few minutes. Server only.
create function public.admin_export_unlocked(p_user_id uuid, p_session_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not coalesce((select login_code_required from public.admin_security where id), false)
    or exists (
      select 1 from public.admin_export_unlocks u
      where u.session_id = p_session_id and u.user_id = p_user_id and u.expires_at > now()
    );
$$;

-- Access: only the server's service role.
revoke all on public.admin_export_codes, public.admin_export_unlocks from anon, authenticated;
grant all on public.admin_export_codes, public.admin_export_unlocks to service_role;
alter table public.admin_export_codes enable row level security;
alter table public.admin_export_unlocks enable row level security;

revoke all on function public.create_admin_export_code(uuid, uuid, text, integer) from public, anon, authenticated;
revoke all on function public.verify_admin_export_code(uuid, uuid, text, integer) from public, anon, authenticated;
revoke all on function public.admin_export_unlocked(uuid, uuid) from public, anon, authenticated;
grant execute on function public.create_admin_export_code(uuid, uuid, text, integer) to service_role;
grant execute on function public.verify_admin_export_code(uuid, uuid, text, integer) to service_role;
grant execute on function public.admin_export_unlocked(uuid, uuid) to service_role;
