-- Quote maker: a product line can be counted in containers. The line keeps how many containers,
-- the m² in each and (optionally) the container size; its quantity_sqm is then containers × m² per
-- container, worked out by the form and the server. Lines without containers (and every line made
-- before this) leave the three columns empty and keep the m² typed in.

alter table public.sales_quotation_items
  add column container_type text check (container_type in ('20ft', '40ft', '40ft HC')),
  add column containers integer check (containers > 0),
  add column sqm_per_container numeric(14, 2) check (sqm_per_container > 0),
  add constraint sales_quotation_items_containers_pair
    check ((containers is null) = (sqm_per_container is null));
