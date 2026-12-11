-- Buyer portal, step 3: quotations in the portal.
--
-- A quotation with status "sent" or "accepted" and a buyer_id shows in that buyer's portal. The
-- portal reads it through the server, for the signed-in member's company only, and never shows the
-- private notes. A member who may act on quotes (Owner, Buyer) can accept a sent quotation (it
-- becomes "accepted") or ask for changes (it stays "sent", with their comment); the admin sees the
-- answer on the quotation and gets an email. Sending the quotation to the buyer again clears it.

alter table public.sales_quotations
  add column sent_at timestamptz,
  add column buyer_response text check (buyer_response in ('accepted', 'changes_requested')),
  add column buyer_response_at timestamptz,
  add column buyer_response_by text not null default '' check (length(buyer_response_by) <= 254),
  add column buyer_comment text not null default '' check (length(buyer_comment) <= 2000);

create index sales_quotations_portal_idx on public.sales_quotations (buyer_id, quote_date desc) where status in ('sent', 'accepted');
