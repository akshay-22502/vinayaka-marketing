-- Ports we ship from and deliver to (Admin > Ports). A quotation names its port of loading and
-- port of discharge from this list, for example Mundra to Mombasa for a buyer in Kenya or Uganda.
-- The list starts with the usual ports for India, the UAE, China (where suppliers ship from) and
-- the African buyer countries; the admin adds, edits or removes ports. Admin-only.

create table public.ports (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name <> ''),          -- e.g. "Mundra", "Lagos (Apapa)"
  country text not null check (country <> ''),    -- written out, e.g. "India", "Kenya"
  code text not null default '',                  -- UN/LOCODE, e.g. INMUN
  -- loading: we ship from it; discharge: we deliver to it; both.
  role text not null default 'both' check (role in ('loading', 'discharge', 'both')),
  notes text not null default '',                 -- e.g. "Also serves Uganda by road and rail"
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (name, country)
);
create index ports_sort_idx on public.ports (sort_order, country, name);

create trigger set_updated_at before update on public.ports
  for each row execute function public.set_updated_at();

-- Who may do what: admins only (see 20261019000002_security.sql for the model).
revoke all on public.ports from anon, authenticated;
grant select, insert, update, delete on public.ports to authenticated;
grant all on public.ports to service_role;

alter table public.ports enable row level security;

create policy "Admins have full access" on public.ports
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

insert into public.ports (name, country, code, role, notes, sort_order) values
  ('Mundra', 'India', 'INMUN', 'both', 'Gujarat. Closest big container port to Ahmedabad.', 10),
  ('Nhava Sheva (JNPT)', 'India', 'INNSA', 'both', 'Mumbai.', 11),
  ('Hazira', 'India', 'INHZA', 'both', 'Surat, Gujarat.', 12),
  ('Kandla (Deendayal)', 'India', 'INIXY', 'both', 'Gujarat.', 13),
  ('Chennai', 'India', 'INMAA', 'both', '', 14),
  ('Jebel Ali', 'UAE', 'AEJEA', 'both', 'Dubai.', 20),
  ('Shanghai', 'China', 'CNSHA', 'loading', '', 30),
  ('Qingdao', 'China', 'CNTAO', 'loading', '', 31),
  ('Tianjin (Xingang)', 'China', 'CNTXG', 'loading', '', 32),
  ('Ningbo', 'China', 'CNNGB', 'loading', '', 33),
  ('Mombasa', 'Kenya', 'KEMBA', 'discharge', 'Also serves Uganda by road and rail.', 40),
  ('Dar es Salaam', 'Tanzania', 'TZDAR', 'discharge', 'Also serves Uganda and Rwanda by road.', 41),
  ('Lagos (Apapa)', 'Nigeria', 'NGAPP', 'discharge', '', 42),
  ('Lagos (Tin Can Island)', 'Nigeria', 'NGTIN', 'discharge', '', 43),
  ('Tema', 'Ghana', 'GHTEM', 'discharge', '', 44),
  ('Durban', 'South Africa', 'ZADUR', 'discharge', '', 45),
  ('Djibouti', 'Djibouti', 'DJJIB', 'discharge', 'Main sea port for Ethiopia, then by road or rail to Addis Ababa.', 46),
  ('Alexandria', 'Egypt', 'EGALY', 'discharge', '', 47);
