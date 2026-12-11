-- A fresh emailed code before an admin sees or downloads bulk data:
--   'lists'  - opening Admin > Buyers or Admin > Suppliers (the lists),
--   'export' - any Excel/PDF download of those lists.
--
-- Works like the sign-in code (20261201000001): the server emails a 6-digit code to
-- admin_security.login_code_email, stores only a hash bound to the Supabase session and the
-- purpose, and the admin types it in. A right code unlocks that purpose for that one session
-- (admin_data_unlocks): exports for a fixed few minutes, lists for a while after the last list
-- view (each view moves the end on). The pages and routes ask admin_data_unlocked() first.
--
-- These codes follow the same switch as sign-in codes: while login_code_required is false
-- (only ever during a lockout recovery), no code is asked for.

create table public.admin_data_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid not null,
  purpose text not null check (purpose in ('lists', 'export')),
  -- sha256 hex of "<purpose>:<session_id>:<code>", made by the server. The code itself is never stored.
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index admin_data_codes_session_idx on public.admin_data_codes (session_id, purpose, created_at desc);

create table public.admin_data_unlocks (
  session_id uuid not null,
  purpose text not null check (purpose in ('lists', 'export')),
  user_id uuid not null references auth.users (id) on delete cascade,
  unlocked_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key (session_id, purpose)
);

-- Stores a new code for a session and purpose, and retires the older ones. Server only.
create function public.create_admin_data_code(p_user_id uuid, p_session_id uuid, p_purpose text, p_code_hash text, p_ttl_seconds integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.admin_data_codes set used_at = now()
  where session_id = p_session_id and purpose = p_purpose and used_at is null;
  insert into public.admin_data_codes (user_id, session_id, purpose, code_hash, expires_at)
  values (p_user_id, p_session_id, p_purpose, p_code_hash, now() + make_interval(secs => p_ttl_seconds));
  delete from public.admin_data_codes where created_at < now() - interval '7 days';
  delete from public.admin_data_unlocks where expires_at < now() - interval '7 days';
end;
$$;

-- Checks a typed code against the session's latest one for the purpose. Returns 'ok' (unlocked
-- for p_unlock_minutes), 'wrong', 'too_many' (5 wrong tries: ask for a new code) or 'expired'
-- (no live code). Server only.
create function public.verify_admin_data_code(p_user_id uuid, p_session_id uuid, p_purpose text, p_code_hash text, p_unlock_minutes integer)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  code public.admin_data_codes;
begin
  select * into code
  from public.admin_data_codes
  where session_id = p_session_id and user_id = p_user_id and purpose = p_purpose and used_at is null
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
    update public.admin_data_codes set attempts = attempts + 1 where id = code.id;
    return case when code.attempts + 1 >= 5 then 'too_many' else 'wrong' end;
  end if;

  update public.admin_data_codes set used_at = now() where id = code.id;
  insert into public.admin_data_unlocks (session_id, purpose, user_id, expires_at)
  values (p_session_id, p_purpose, p_user_id, now() + make_interval(mins => p_unlock_minutes))
  on conflict (session_id, purpose) do update set unlocked_at = now(), expires_at = excluded.expires_at, user_id = excluded.user_id;
  return 'ok';
end;
$$;

-- Whether this session may see or download the data now: codes are off, or it has a live unlock
-- for the purpose. With p_extend_minutes > 0, a live unlock is moved on to at least that many
-- minutes from now (the lists stay open while they are in use). Server only.
create function public.admin_data_unlocked(p_user_id uuid, p_session_id uuid, p_purpose text, p_extend_minutes integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce((select login_code_required from public.admin_security where id), false) then
    return true;
  end if;
  update public.admin_data_unlocks u
  set expires_at = greatest(u.expires_at, now() + make_interval(mins => greatest(p_extend_minutes, 0)))
  where u.session_id = p_session_id and u.user_id = p_user_id and u.purpose = p_purpose and u.expires_at > now();
  return found;
end;
$$;

-- Access: only the server's service role.
revoke all on public.admin_data_codes, public.admin_data_unlocks from anon, authenticated;
grant all on public.admin_data_codes, public.admin_data_unlocks to service_role;
alter table public.admin_data_codes enable row level security;
alter table public.admin_data_unlocks enable row level security;

revoke all on function public.create_admin_data_code(uuid, uuid, text, text, integer) from public, anon, authenticated;
revoke all on function public.verify_admin_data_code(uuid, uuid, text, text, integer) from public, anon, authenticated;
revoke all on function public.admin_data_unlocked(uuid, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.create_admin_data_code(uuid, uuid, text, text, integer) to service_role;
grant execute on function public.verify_admin_data_code(uuid, uuid, text, text, integer) to service_role;
grant execute on function public.admin_data_unlocked(uuid, uuid, text, integer) to service_role;
