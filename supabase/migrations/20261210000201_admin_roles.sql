-- Team members in the admin panel: roles, section levels, countries, and a sign-in log.
--
-- Until now every row in public.admins could do everything. From here:
--
--  * Super admins (admins.is_super) still can. Every admin that exists when this runs becomes one,
--    so nothing changes for Akshay. Only a super admin can manage team members and roles, and only
--    the database (SQL Editor) can make someone a super admin.
--  * Everyone else gets a level per section of the admin panel: 0 hidden, 1 view, 2 view and edit.
--    A role (admin_roles + admin_role_sections) sets the levels; a person can have their own level
--    for any section (admin_user_sections), which wins over the role's.
--  * admins.countries limits which countries' data a person sees (buyers, suppliers, people, notes,
--    quote requests, quotations, campaign emails, supplier quotes, purchases). Null = all countries.
--    Codes are ISO two-letter codes (IN, AE, KE, CN, ...). Suppliers keep their country as a name
--    ("China"), which public.country_code() turns into a code.
--  * admins.active = false turns a person off at once: is_admin() is false for them.
--  * Every row level security policy for the admin now checks the section level and the countries,
--    so the database refuses what the screens hide, whatever the request.
--  * admin_login_log keeps every sign-in step (password, code sent, code right or wrong, sign out).
--
-- Sign-in codes still go to admin_security.login_code_email (Akshay's address) for everyone.

-- Sections ----------------------------------------------------------------------------------------

-- Keep in step with ADMIN_SECTIONS in src/lib/admin/access.ts.
create function public.admin_section_valid(p_section text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_section in (
    'inbox', 'analytics', 'exports',
    'buyers', 'buyer_types', 'people', 'campaigns', 'quotes', 'quotations',
    'suppliers', 'supplier_quotes', 'purchases', 'ports', 'document_categories',
    'products', 'categories', 'applications', 'certifications', 'projects', 'settings'
  );
$$;

-- Country names as typed on suppliers ("China"), or codes, to a two-letter code. Unknown names are
-- returned in capitals, so they never match a code by accident.
create function public.country_code(p_country text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_country is null or btrim(p_country) = '' then null
    when btrim(p_country) ~ '^[A-Za-z]{2}$' then upper(btrim(p_country))
    else coalesce(
      (
        select code from (values
          ('india', 'IN'), ('china', 'CN'), ('uae', 'AE'), ('united arab emirates', 'AE'),
          ('saudi arabia', 'SA'), ('oman', 'OM'), ('qatar', 'QA'), ('kuwait', 'KW'), ('bahrain', 'BH'),
          ('egypt', 'EG'), ('south africa', 'ZA'), ('kenya', 'KE'), ('nigeria', 'NG'), ('tanzania', 'TZ'),
          ('ethiopia', 'ET'), ('ghana', 'GH'), ('uganda', 'UG'), ('zambia', 'ZM'), ('zimbabwe', 'ZW'),
          ('mozambique', 'MZ'), ('namibia', 'NA'), ('botswana', 'BW'), ('angola', 'AO'),
          ('dr congo', 'CD'), ('rwanda', 'RW'), ('morocco', 'MA'), ('algeria', 'DZ'),
          ('cote d''ivoire', 'CI'), ('côte d''ivoire', 'CI'), ('senegal', 'SN'), ('cameroon', 'CM'),
          ('spain', 'ES'), ('canada', 'CA'), ('turkey', 'TR'), ('türkiye', 'TR'), ('vietnam', 'VN'),
          ('thailand', 'TH'), ('malaysia', 'MY'), ('indonesia', 'ID'), ('south korea', 'KR'),
          ('korea', 'KR'), ('germany', 'DE'), ('italy', 'IT'), ('united states', 'US'), ('usa', 'US'),
          ('united kingdom', 'GB'), ('uk', 'GB'), ('bangladesh', 'BD'), ('sri lanka', 'LK'),
          ('nepal', 'NP'), ('pakistan', 'PK'), ('taiwan', 'TW'), ('japan', 'JP')
        ) as names (name, code)
        where names.name = lower(btrim(p_country))
      ),
      upper(btrim(p_country))
    )
  end;
$$;

-- Roles -------------------------------------------------------------------------------------------

create table public.admin_roles (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 60),
  description text not null default '' check (length(description) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index admin_roles_name_idx on public.admin_roles (lower(btrim(name)));

create table public.admin_role_sections (
  role_id uuid not null references public.admin_roles (id) on delete cascade,
  section text not null check (public.admin_section_valid(section)),
  level smallint not null check (level in (1, 2)),
  primary key (role_id, section)
);

-- Team members --------------------------------------------------------------------------------------

alter table public.admins
  add column name text not null default '' check (length(name) <= 100),
  add column email text not null default '',
  add column is_super boolean not null default false,
  add column active boolean not null default true,
  add column role_id uuid references public.admin_roles (id) on delete set null,
  add column countries text[] check (countries is null or array_position(countries, null) is null),
  add column updated_at timestamptz not null default now();

-- Everyone who was an admin before roles existed keeps full access.
update public.admins set is_super = true;
update public.admins a set email = coalesce(u.email, '') from auth.users u where u.id = a.user_id;

-- A person's own level for a section, over their role's. 0 hides a section the role shows.
create table public.admin_user_sections (
  user_id uuid not null references public.admins (user_id) on delete cascade,
  section text not null check (public.admin_section_valid(section)),
  level smallint not null check (level in (0, 1, 2)),
  primary key (user_id, section)
);

-- Sign-in log ---------------------------------------------------------------------------------------

create table public.admin_login_log (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null,
  email text not null default '',
  name text not null default '',
  event text not null check (event in (
    'password_ok', 'password_wrong', 'code_sent', 'code_ok', 'code_wrong', 'code_locked',
    'turned_off', 'signed_out'
  )),
  ip text not null default '',
  device text not null default '',
  at timestamptz not null default now()
);
create index admin_login_log_at_idx on public.admin_login_log (at desc);
create index admin_login_log_user_idx on public.admin_login_log (user_id, at desc);

-- Who is signed in ------------------------------------------------------------------------------------

-- An active admin account, and (when codes are on) a session that entered the emailed code.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins where user_id = auth.uid() and active)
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

-- An active admin account, whatever its session. A turned-off account is not one.
create or replace function public.is_admin_account()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins where user_id = auth.uid() and active);
$$;

create function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin() and exists (select 1 from public.admins where user_id = auth.uid() and is_super);
$$;

-- Whether the signed-in admin has at least p_level (1 view, 2 edit) on any of p_sections.
create function public.admin_can(p_sections text[], p_level integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin() and exists (
    select 1
    from public.admins a
    where a.user_id = auth.uid()
      and (
        a.is_super
        or exists (
          select 1
          from unnest(p_sections) as s (section)
          left join public.admin_user_sections us on us.user_id = a.user_id and us.section = s.section
          left join public.admin_role_sections rs on rs.role_id = a.role_id and rs.section = s.section
          where coalesce(us.level, rs.level, 0) >= p_level
        )
      )
  );
$$;

-- The countries the signed-in admin may see: null for all of them (super admins, and anyone with no
-- list), an empty list for someone who is not an admin.
create function public.admin_countries()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not public.is_admin() then '{}'::text[]
    else (select case when a.is_super then null else a.countries end from public.admins a where a.user_id = auth.uid())
  end;
$$;

-- What the signed-in admin may do, for the server to build menus and checks from:
-- { "super": bool, "name": text, "countries": [..] or null, "sections": { "buyers": 2, ... } }.
-- Null when the caller is not a signed-in admin.
create function public.admin_my_access()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when not public.is_admin() then null else (
    select jsonb_build_object(
      'super', a.is_super,
      'name', a.name,
      'countries', case when a.is_super then null else to_jsonb(a.countries) end,
      'sections', coalesce((
        select jsonb_object_agg(x.section, x.level)
        from (
          select coalesce(us.section, rs.section) as section, coalesce(us.level, rs.level) as level
          from (select * from public.admin_role_sections where role_id = a.role_id) rs
          full join (select * from public.admin_user_sections where user_id = a.user_id) us on us.section = rs.section
        ) x
        where x.level > 0
      ), '{}'::jsonb)
    )
    from public.admins a
    where a.user_id = auth.uid()
  ) end;
$$;

revoke all on function public.is_super_admin(), public.admin_can(text[], integer), public.admin_countries(),
  public.admin_my_access() from public, anon;
grant execute on function public.is_super_admin(), public.admin_can(text[], integer), public.admin_countries(),
  public.admin_my_access() to authenticated, service_role;
grant execute on function public.country_code(text), public.admin_section_valid(text) to anon, authenticated, service_role;

-- Access to the team tables ---------------------------------------------------------------------------

alter table public.admin_roles enable row level security;
alter table public.admin_role_sections enable row level security;
alter table public.admin_user_sections enable row level security;
alter table public.admin_login_log enable row level security;

revoke all on public.admin_roles, public.admin_role_sections, public.admin_user_sections, public.admin_login_log
  from anon, authenticated;
grant select, insert, update, delete on public.admin_roles, public.admin_role_sections, public.admin_user_sections
  to authenticated;
grant all on public.admin_roles, public.admin_role_sections, public.admin_user_sections, public.admin_login_log
  to service_role;
grant select on public.admin_login_log to authenticated;

create policy "Super admins manage roles" on public.admin_roles
  for all to authenticated using ((select public.is_super_admin())) with check ((select public.is_super_admin()));
create policy "Super admins manage role sections" on public.admin_role_sections
  for all to authenticated using ((select public.is_super_admin())) with check ((select public.is_super_admin()));
create policy "Super admins manage person sections" on public.admin_user_sections
  for all to authenticated using ((select public.is_super_admin())) with check ((select public.is_super_admin()));
create policy "Super admins read the sign-in log" on public.admin_login_log
  for select to authenticated using ((select public.is_super_admin()));

-- admins: a person reads their own row; only a super admin changes anything, and nobody can make a
-- super admin or change one through the API (that is done in the SQL Editor).
drop policy "Admins have full access" on public.admins;
create policy "Admins read their own row" on public.admins
  for select to authenticated using (user_id = (select auth.uid()) or (select public.is_super_admin()));
create policy "Super admins add team members" on public.admins
  for insert to authenticated with check ((select public.is_super_admin()) and not is_super);
create policy "Super admins change team members" on public.admins
  for update to authenticated
  using ((select public.is_super_admin()) and not is_super)
  with check ((select public.is_super_admin()) and not is_super);
create policy "Super admins remove team members" on public.admins
  for delete to authenticated using ((select public.is_super_admin()) and not is_super);

-- Section and country rules on the data ------------------------------------------------------------------
--
-- Each admin table gets two policies in place of "Admins have full access":
--   "Admins read": a view level on one of the reading sections, and the country rule.
--   "Admins edit": an edit level on one of the editing sections, and the country rule.
-- Reading sections null = any signed-in admin may read (lists other pages pick from, such as buyers
-- in the Quote maker). The country rule reads other tables through their own policies, so a quotation
-- of a buyer you cannot see is hidden too.

create function pg_temp.set_admin_policies(p_table text, p_read text[], p_edit text[], p_scope text)
returns void
language plpgsql
as $$
declare
  read_check text;
  edit_check text;
begin
  read_check := case when p_read is null then '(select public.is_admin())'
    else format('(select public.admin_can(%L::text[], 1))', p_read) end;
  edit_check := format('(select public.admin_can(%L::text[], 2))', p_edit);
  if p_scope is not null then
    read_check := read_check || ' and (' || p_scope || ')';
    edit_check := edit_check || ' and (' || p_scope || ')';
  end if;
  execute format('drop policy if exists "Admins have full access" on public.%I', p_table);
  execute format('create policy "Admins read" on public.%I for select to authenticated using (%s)', p_table, read_check);
  execute format('create policy "Admins edit" on public.%I for all to authenticated using (%s) with check (%s)',
    p_table, edit_check, edit_check);
end;
$$;

-- Shorthands for the country rule. "All" = the admin sees every country.
-- c: the admin's countries, as a subquery for "in" ("= any((select ...))" does not work on an array).
do $$
declare
  c constant text := '(select unnest(public.admin_countries()))';
  all_countries constant text := '(select public.admin_countries()) is null';
  buyer_ok constant text := 'exists (select 1 from public.wholesale_buyers b where b.id = %s)';
  supplier_ok constant text := 'exists (select 1 from public.suppliers s where s.id = %s)';
begin
  -- Selling
  perform pg_temp.set_admin_policies('wholesale_buyers', null,
    array['buyers', 'people', 'campaigns', 'inbox', 'quotations'],
    format('%s or country in %s', all_countries, c));
  perform pg_temp.set_admin_policies('wholesale_buyer_notes', array['buyers', 'campaigns', 'inbox', 'quotations'],
    array['buyers', 'campaigns', 'inbox', 'quotations'],
    format(buyer_ok, 'buyer_id'));
  -- Email and call logs per buyer (migration 20261210000101_buyer_logs.sql).
  perform pg_temp.set_admin_policies('wholesale_buyer_logs', array['buyers', 'campaigns', 'inbox'],
    array['buyers', 'campaigns', 'inbox'],
    format(buyer_ok, 'buyer_id'));
  perform pg_temp.set_admin_policies('buyer_types', null, array['buyer_types'], null);
  perform pg_temp.set_admin_policies('people', null, array['buyers', 'suppliers', 'people'],
    format('(buyer_id is not null and %s) or (supplier_id is not null and %s) or (buyer_id is null and supplier_id is null and %s)',
      format(buyer_ok, 'buyer_id'), format(supplier_ok, 'supplier_id'), all_countries));
  perform pg_temp.set_admin_policies('portal_members', array['buyers'], array['buyers'], format(buyer_ok, 'buyer_id'));
  perform pg_temp.set_admin_policies('email_templates', array['campaigns', 'buyers', 'suppliers', 'inbox'], array['campaigns'], null);
  -- A campaign for countries the admin does not have is hidden; "every country" and "all Africa"
  -- campaigns are shown, and sending them only reaches the buyers the admin can see.
  perform pg_temp.set_admin_policies('email_campaigns', array['campaigns', 'buyers', 'suppliers'], array['campaigns'],
    format($f$%1$s
      or (coalesce(audience, 'buyers') = 'buyers' and (coalesce(country, '') in ('', 'AF') or country in %2$s))
      or (audience = 'suppliers' and (coalesce(supplier_country, '') = '' or public.country_code(supplier_country) in %2$s))$f$,
      all_countries, c));
  perform pg_temp.set_admin_policies('email_campaign_recipients', array['campaigns', 'buyers', 'suppliers'],
    array['campaigns', 'buyers', 'suppliers'],
    format('(buyer_id is not null and %s) or (supplier_id is not null and %s) or (buyer_id is null and supplier_id is null and %s)',
      format(buyer_ok, 'buyer_id'), format(supplier_ok, 'supplier_id'), all_countries));
  perform pg_temp.set_admin_policies('quote_requests', array['quotes', 'quotations'], array['quotes'],
    format('%s or country in %s', all_countries, c));
  perform pg_temp.set_admin_policies('quote_recipients', array['settings'], array['settings'], null);
  -- A quotation without a buyer from the list has no country, so only all-country admins see it.
  perform pg_temp.set_admin_policies('sales_quotations', array['quotations', 'buyers'], array['quotations'],
    format('(buyer_id is not null and %s) or (buyer_id is null and %s)', format(buyer_ok, 'buyer_id'), all_countries));
  perform pg_temp.set_admin_policies('sales_quotation_items', array['quotations', 'buyers'], array['quotations'],
    'exists (select 1 from public.sales_quotations q where q.id = quotation_id)');
  perform pg_temp.set_admin_policies('ports', null, array['ports'], null);

  -- Buying
  perform pg_temp.set_admin_policies('suppliers', null, array['suppliers', 'people', 'campaigns', 'supplier_quotes'],
    format('%s or public.country_code(country) in %s', all_countries, c));
  perform pg_temp.set_admin_policies('supplier_quotes', array['supplier_quotes', 'suppliers', 'purchases'],
    array['supplier_quotes'], format(supplier_ok, 'supplier_id'));
  perform pg_temp.set_admin_policies('quote_comparisons', array['supplier_quotes', 'suppliers', 'purchases'],
    array['supplier_quotes'], null);
  perform pg_temp.set_admin_policies('purchases', array['purchases', 'suppliers', 'supplier_quotes'],
    array['purchases', 'supplier_quotes'],
    format('%s or destination in %s', all_countries, c));
  perform pg_temp.set_admin_policies('purchase_items', array['purchases', 'suppliers', 'supplier_quotes'],
    array['purchases', 'supplier_quotes'], 'exists (select 1 from public.purchases p where p.id = purchase_id)');
  perform pg_temp.set_admin_policies('purchase_costs', array['purchases', 'suppliers', 'supplier_quotes'],
    array['purchases'], 'exists (select 1 from public.purchases p where p.id = purchase_id)');
  perform pg_temp.set_admin_policies('purchase_documents', array['purchases', 'document_categories'],
    array['purchases'], 'exists (select 1 from public.purchases p where p.id = purchase_id)');
  perform pg_temp.set_admin_policies('document_categories', null, array['document_categories'], null);

  -- Website (each table keeps its public "Anyone can read published ..." policy)
  perform pg_temp.set_admin_policies('products', null, array['products'], null);
  perform pg_temp.set_admin_policies('spec_models', null, array['products'], null);
  perform pg_temp.set_admin_policies('spec_properties', null, array['products'], null);
  perform pg_temp.set_admin_policies('spec_values', null, array['products'], null);
  perform pg_temp.set_admin_policies('categories', null, array['categories', 'products'], null);
  perform pg_temp.set_admin_policies('applications', null, array['applications'], null);
  perform pg_temp.set_admin_policies('product_applications', null, array['products', 'applications'], null);
  perform pg_temp.set_admin_policies('certifications', null, array['certifications'], null);
  perform pg_temp.set_admin_policies('projects', null, array['projects'], null);
  perform pg_temp.set_admin_policies('project_products', null, array['projects'], null);
  perform pg_temp.set_admin_policies('site_settings', null, array['settings'], null);
end;
$$;

-- Who was emailed when: read with the sections that show it, only for buyers/suppliers you can see.
drop policy "Admins can read" on public.buyer_email_log;
create policy "Admins can read" on public.buyer_email_log
  for select to authenticated
  using (
    (select public.admin_can(array['campaigns', 'buyers', 'suppliers'], 1))
    and (
      (buyer_id is not null and exists (select 1 from public.wholesale_buyers b where b.id = buyer_id))
      or (supplier_id is not null and exists (select 1 from public.suppliers s where s.id = supplier_id))
      or (buyer_id is null and supplier_id is null and (select public.admin_countries()) is null)
    )
  );

-- Files ----------------------------------------------------------------------------------------------

drop policy "Admins manage public media" on storage.objects;
create policy "Admins manage public media" on storage.objects
  for all to authenticated
  using (bucket_id = 'public-media' and (select public.admin_can(
    array['products', 'categories', 'applications', 'certifications', 'projects', 'settings'], 2)))
  with check (bucket_id = 'public-media' and (select public.admin_can(
    array['products', 'categories', 'applications', 'certifications', 'projects', 'settings'], 2)));

-- The private documents bucket holds purchase files (purchases/<purchase id>/<file>) and files
-- uploaded for emails (email-attachments/...).
drop policy "Admins manage purchase documents" on storage.objects;
create policy "Admins read purchase documents" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'purchase-documents'
    and (
      ((storage.foldername(name))[1] = 'purchases'
        and (select public.admin_can(array['purchases', 'document_categories'], 1))
        and exists (select 1 from public.purchases p where p.id::text = (storage.foldername(name))[2]))
      or ((storage.foldername(name))[1] = 'email-attachments'
        and (select public.admin_can(array['inbox', 'buyers', 'suppliers', 'campaigns'], 2)))
      or (select public.is_super_admin())
    )
  );
create policy "Admins manage purchase documents" on storage.objects
  for all to authenticated
  using (
    bucket_id = 'purchase-documents'
    and (
      ((storage.foldername(name))[1] = 'purchases'
        and (select public.admin_can(array['purchases'], 2))
        and exists (select 1 from public.purchases p where p.id::text = (storage.foldername(name))[2]))
      or ((storage.foldername(name))[1] = 'email-attachments'
        and (select public.admin_can(array['inbox', 'buyers', 'suppliers', 'campaigns'], 2)))
      or (select public.is_super_admin())
    )
  )
  with check (
    bucket_id = 'purchase-documents'
    and (
      ((storage.foldername(name))[1] = 'purchases'
        and (select public.admin_can(array['purchases'], 2))
        and exists (select 1 from public.purchases p where p.id::text = (storage.foldername(name))[2]))
      or ((storage.foldername(name))[1] = 'email-attachments'
        and (select public.admin_can(array['inbox', 'buyers', 'suppliers', 'campaigns'], 2)))
      or (select public.is_super_admin())
    )
  );

drop policy "Admins read quote attachments" on storage.objects;
create policy "Admins read quote attachments" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'quote-attachments'
    and (select public.admin_can(array['quotes'], 1))
    and ((select public.admin_countries()) is null
      or exists (select 1 from public.quote_requests q where q.attachment_path = name))
  );

-- Every admin table must now go through the section rules: no "full access" policy may be left.
do $$
declare
  leftover text;
begin
  select string_agg(tablename, ', ') into leftover
  from pg_policies
  where schemaname = 'public' and policyname = 'Admins have full access';
  if leftover is not null then
    raise exception 'Tables still give every admin full access: %', leftover;
  end if;
end;
$$;
