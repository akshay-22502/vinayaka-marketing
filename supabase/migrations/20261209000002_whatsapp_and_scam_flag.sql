-- A WhatsApp number of its own on buyers and suppliers (blank when it is the mobile number, as on
-- people), and a "Scam company" flag with a short reason, so a company found to be a scam is marked
-- in red everywhere, left out of campaign emails and can be hidden from the lists.
alter table public.wholesale_buyers
  add column whatsapp text not null default '' check (char_length(whatsapp) <= 100),
  add column is_scam boolean not null default false,
  add column scam_reason text not null default '' check (char_length(scam_reason) <= 1000);

alter table public.suppliers
  add column whatsapp text not null default '' check (char_length(whatsapp) <= 100),
  add column is_scam boolean not null default false,
  add column scam_reason text not null default '' check (char_length(scam_reason) <= 1000);
