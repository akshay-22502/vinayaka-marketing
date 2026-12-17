-- The buyer's Google Maps listing: a link to it, the opening hours and the phone number it shows.
-- Already added on the live database (migration add_google_listing_fields_to_wholesale_buyers,
-- 2026-12-17); this copy keeps local and test databases the same. Filled from the listing, so
-- each may be empty.
alter table public.wholesale_buyers
  add column if not exists google_maps_url text,
  add column if not exists google_hours text,
  add column if not exists google_phone text;
