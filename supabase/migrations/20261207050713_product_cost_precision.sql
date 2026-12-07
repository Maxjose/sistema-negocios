begin;

set local lock_timeout = '5s';

-- Recreate the column-specific pricing trigger in the same transaction.
drop trigger products_calculate_price on public.products;

alter table public.products
  alter column cost_price type numeric(16, 4);
alter table public.sale_items
  alter column unit_cost type numeric(16, 4);

create trigger products_calculate_price
before insert or update of cost_price, sale_price, pricing_mode, markup_percent, business_id
on public.products for each row execute function private.calculate_product_price();

notify pgrst, 'reload schema';

commit;
