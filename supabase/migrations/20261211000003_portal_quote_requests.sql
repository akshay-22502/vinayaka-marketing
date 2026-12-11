-- Buyer portal, step 4: quote requests from the portal.
--
-- A member who may request quotes (Owner, Buyer) can send a new quote request from the portal. It is
-- saved in quote_requests like a website request, so it shows in Admin > Quote requests, but it also
-- records which company sent it, who sent it, and the earlier quotation it repeats ("Request
-- again"). The server writes it with the service role, for the signed-in member's company only;
-- buyers still have no direct access to quote_requests.

alter table public.quote_requests
  add column buyer_id uuid references public.wholesale_buyers (id) on delete set null,
  add column requested_by text not null default '' check (length(requested_by) <= 254),
  add column from_quotation_id uuid references public.sales_quotations (id) on delete set null;

create index quote_requests_buyer_idx on public.quote_requests (buyer_id, created_at desc) where buyer_id is not null;
