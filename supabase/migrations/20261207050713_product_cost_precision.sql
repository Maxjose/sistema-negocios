begin;

alter table public.products
  alter column cost_price type numeric(16, 4);
alter table public.sale_items
  alter column unit_cost type numeric(16, 4);

notify pgrst, 'reload schema';

commit;
