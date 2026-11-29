-- Buyers and campaigns in Africa: road contractors in the big African road markets join the
-- India and UAE buyers. The website's own tables (quote requests, projects, purchases) stay
-- India and UAE only.
--
-- wholesale_buyers.country: India, UAE, Kenya, Nigeria, Tanzania, Ethiopia, Ghana, South Africa,
--   Egypt, Uganda.
-- email_campaigns.country: any of those, 'AF' for every African country at once, or null for
--   every country.

alter table public.wholesale_buyers drop constraint wholesale_buyers_country_check;
alter table public.wholesale_buyers add constraint wholesale_buyers_country_check
  check (country in ('IN', 'AE', 'KE', 'NG', 'TZ', 'ET', 'GH', 'ZA', 'EG', 'UG'));

alter table public.email_campaigns drop constraint email_campaigns_country_check;
alter table public.email_campaigns add constraint email_campaigns_country_check
  check (country in ('IN', 'AE', 'KE', 'NG', 'TZ', 'ET', 'GH', 'ZA', 'EG', 'UG', 'AF'));
