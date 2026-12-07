-- People: the contacts at each company, several per buyer or supplier, each with their own
-- position, phone, WhatsApp and email. One person per company can be the main contact; their name
-- is copied into the company's contact_person, which campaigns ({{first_name}}), the quote maker
-- and the "Has contact person" filter already read. Admin-only, like the buyers and suppliers.

create table public.people (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid references public.wholesale_buyers (id) on delete cascade,
  supplier_id uuid references public.suppliers (id) on delete cascade,
  title text not null default '' check (title in ('', 'Mr.', 'Ms.', 'Mrs.', 'Miss', 'Dr.', 'Eng.')),
  name text not null check (name <> ''),
  position text not null default '',            -- e.g. Sales Manager
  department text not null default '',          -- e.g. Purchase, Projects
  phone text not null default '',               -- office / direct line
  mobile text not null default '',
  whatsapp text not null default '',            -- blank when it is the mobile number
  email text not null default '',
  linkedin text not null default '',
  address text not null default '',             -- only when it differs from the company's
  notes text not null default '',
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Each person belongs to exactly one company: a buyer or a supplier.
  check (num_nonnulls(buyer_id, supplier_id) = 1)
);
create index people_buyer_id_idx on public.people (buyer_id) where buyer_id is not null;
create index people_supplier_id_idx on public.people (supplier_id) where supplier_id is not null;
create unique index people_one_primary_per_buyer on public.people (buyer_id) where is_primary and buyer_id is not null;
create unique index people_one_primary_per_supplier on public.people (supplier_id) where is_primary and supplier_id is not null;

create trigger set_updated_at before update on public.people
  for each row execute function public.set_updated_at();

-- Before a save: the first person at a company becomes its main contact, and making someone the
-- main contact takes it from whoever had it. Runs as the caller, so RLS still applies.
create function public.people_before_save()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and not new.is_primary and not exists (
    select 1 from public.people p
     where p.is_primary
       and (p.buyer_id = new.buyer_id or p.supplier_id = new.supplier_id)
  ) then
    new.is_primary := true;
  end if;

  if new.is_primary then
    update public.people p
       set is_primary = false
     where p.is_primary
       and p.id <> new.id
       and (p.buyer_id = new.buyer_id or p.supplier_id = new.supplier_id);
  end if;
  return new;
end;
$$;
revoke all on function public.people_before_save() from public, anon, authenticated;

create trigger before_save before insert or update on public.people
  for each row execute function public.people_before_save();

-- After a change: when the main contact left a company (deleted, or moved to another company), the
-- longest-listed person there takes over; then each company touched gets its contact_person again.
-- A company being deleted is skipped: its people go with it.
create function public.people_after_change()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  next_id uuid;
  companies uuid[] := '{}';
  pair uuid[];
  main_name text;
begin
  if tg_op in ('UPDATE', 'DELETE') and old.is_primary and (
       tg_op = 'DELETE'
       or new.buyer_id is distinct from old.buyer_id
       or new.supplier_id is distinct from old.supplier_id
     )
     and (
       exists (select 1 from public.wholesale_buyers b where b.id = old.buyer_id)
       or exists (select 1 from public.suppliers s where s.id = old.supplier_id)
     ) then
    select p.id into next_id
      from public.people p
     where (p.buyer_id = old.buyer_id or p.supplier_id = old.supplier_id)
     order by p.created_at, p.id
     limit 1;
    if next_id is not null then
      update public.people set is_primary = true where id = next_id;
    end if;
  end if;

  -- Each company touched gets its main contact's name ("Mr. Nevon Naidoo") as contact_person,
  -- or "" when it has none. Inline rather than a helper function, which the admin would need
  -- EXECUTE on (and could then call through the API).
  if tg_op in ('INSERT', 'UPDATE') then
    companies := companies || array[[new.buyer_id, new.supplier_id]];
  end if;
  if tg_op = 'DELETE' or (
       tg_op = 'UPDATE'
       and (new.buyer_id is distinct from old.buyer_id or new.supplier_id is distinct from old.supplier_id)
     ) then
    companies := companies || array[[old.buyer_id, old.supplier_id]];
  end if;

  foreach pair slice 1 in array companies loop
    main_name := null;
    select trim(p.title || ' ' || p.name) into main_name
      from public.people p
     where p.is_primary
       and (p.buyer_id = pair[1] or p.supplier_id = pair[2])
     limit 1;
    main_name := coalesce(main_name, '');
    if pair[1] is not null then
      update public.wholesale_buyers set contact_person = main_name
       where id = pair[1] and contact_person is distinct from main_name;
    end if;
    if pair[2] is not null then
      update public.suppliers set contact_person = main_name
       where id = pair[2] and contact_person is distinct from main_name;
    end if;
  end loop;
  return null;
end;
$$;
revoke all on function public.people_after_change() from public, anon, authenticated;

create trigger after_change after insert or update or delete on public.people
  for each row execute function public.people_after_change();

-- Who may do what: admins only (see 20261019000002_security.sql for the model).
revoke all on public.people from anon, authenticated;
grant select, insert, update, delete on public.people to authenticated;
grant all on public.people to service_role;

alter table public.people enable row level security;

create policy "Admins have full access" on public.people
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- The single contact_person text on buyers and suppliers becomes people. It is written like
-- "Mr. Nevon Naidoo (Sales Manager)", and some hold two people: "Victor Wu; June Liu". Each part
-- becomes a person (title, name, position in brackets); the first one is the main contact.
with parts as (
  select b.id as buyer_id, null::uuid as supplier_id, trim(part.text) as text, part.ord
    from public.wholesale_buyers b,
         unnest(string_to_array(b.contact_person, ';')) with ordinality as part(text, ord)
   where trim(b.contact_person) <> ''
  union all
  select null::uuid, s.id, trim(part.text), part.ord
    from public.suppliers s,
         unnest(string_to_array(s.contact_person, ';')) with ordinality as part(text, ord)
   where trim(s.contact_person) <> ''
),
split as (
  select buyer_id, supplier_id, ord,
         coalesce(trim(substring(text from '\(([^()]*)\)\s*$')), '') as position,
         trim(regexp_replace(text, '\s*\([^()]*\)\s*$', '')) as rest
    from parts
   where text <> ''
),
titled as (
  select buyer_id, supplier_id, ord, position,
         case lower(substring(rest from '^(?:([A-Za-z]+)\.?\s+)'))
           when 'mr' then 'Mr.' when 'ms' then 'Ms.' when 'mrs' then 'Mrs.'
           when 'miss' then 'Miss' when 'dr' then 'Dr.' when 'eng' then 'Eng.' when 'engr' then 'Eng.'
           else ''
         end as title,
         rest
    from split
)
insert into public.people (buyer_id, supplier_id, title, name, position, is_primary)
select buyer_id, supplier_id, title,
       case when title = '' then rest else trim(regexp_replace(rest, '^[A-Za-z]+\.?\s+', '')) end,
       position,
       ord = 1
  from titled
 where rest <> ''
 order by buyer_id, supplier_id, ord;
