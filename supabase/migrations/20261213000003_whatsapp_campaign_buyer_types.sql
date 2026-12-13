-- WhatsApp campaigns can be limited to buyer types (Akshay, 2026-12-13: "send only to contractors").
-- Empty = every type, buyers without a type included.
alter table public.whatsapp_campaigns
  add column buyer_type_ids uuid[] not null default '{}'::uuid[];
