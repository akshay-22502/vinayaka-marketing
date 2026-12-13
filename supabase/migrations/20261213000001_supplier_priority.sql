-- A priority on suppliers (High, Medium or Low, or not set), the same choices as on buyers, so
-- Admin > Suppliers can be filtered and sorted by it.
alter table public.suppliers
  add column priority text check (priority in ('high', 'medium', 'low'));
