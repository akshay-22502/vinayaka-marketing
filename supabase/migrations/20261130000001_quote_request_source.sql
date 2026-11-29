-- Which campaign brought a quote request: the site remembers the UTM tags of a campaign email link
-- (for 30 days) and the quote form sends them, e.g. "email / 1-intro-with-products-day-1".
-- Empty when the visitor did not come from a tagged link.
alter table public.quote_requests
  add column source text not null default ''
  constraint quote_requests_source_length check (char_length(source) <= 120);
