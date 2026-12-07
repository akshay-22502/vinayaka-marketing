-- How a buyer was reached, on the update that records it: a phone call, WhatsApp, an email sent by
-- hand or a meeting. Null for a plain note. Lets Admin > Buyers show "Called <date>" and filter
-- buyers by whether they have been called.
alter table public.wholesale_buyer_notes
  add column method text check (method in ('call', 'whatsapp', 'email', 'meeting'));

-- An update may now be only "I called them", with no note text and no status change.
alter table public.wholesale_buyer_notes drop constraint wholesale_buyer_notes_check;
alter table public.wholesale_buyer_notes
  add constraint wholesale_buyer_notes_check check (body <> '' or status is not null or method is not null);

create index wholesale_buyer_notes_method_idx on public.wholesale_buyer_notes (method, buyer_id) where method is not null;
