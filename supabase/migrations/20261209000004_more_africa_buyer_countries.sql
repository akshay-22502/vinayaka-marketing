-- More African buyer countries: the mining markets (Zambia, Zimbabwe, Mozambique, Namibia,
-- Botswana, Angola, DR Congo) and the road and water markets of Rwanda, Morocco, Algeria,
-- Côte d'Ivoire, Senegal and Cameroon join the eight from 20261130000002. 'AF' on a campaign
-- now reaches all of them.

alter table public.wholesale_buyers drop constraint wholesale_buyers_country_check;
alter table public.wholesale_buyers add constraint wholesale_buyers_country_check
  check (country in ('IN', 'AE', 'KE', 'NG', 'TZ', 'ET', 'GH', 'ZA', 'EG', 'UG',
    'ZM', 'ZW', 'MZ', 'NA', 'BW', 'AO', 'CD', 'RW', 'MA', 'DZ', 'CI', 'SN', 'CM'));

alter table public.email_campaigns drop constraint email_campaigns_country_check;
alter table public.email_campaigns add constraint email_campaigns_country_check
  check (country in ('IN', 'AE', 'KE', 'NG', 'TZ', 'ET', 'GH', 'ZA', 'EG', 'UG',
    'ZM', 'ZW', 'MZ', 'NA', 'BW', 'AO', 'CD', 'RW', 'MA', 'DZ', 'CI', 'SN', 'CM', 'AF'));
