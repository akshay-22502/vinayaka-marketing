-- Where the buyer's Google listing fields came from, and the day they were looked up. Already
-- added on the live database (migration buyer_google_source, 2026-12-17), where the Dec 17 lookup
-- was filled in; this copy keeps local and test databases the same.
alter table public.wholesale_buyers
  add column if not exists google_source text,
  add column if not exists google_checked_on date;
