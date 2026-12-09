begin;

set local lock_timeout = '5s';

drop trigger products_calculate_price on public.products;

alter table public.products alter column sale_price type numeric(16, 4);
alter table public.product_presentations alter column sale_price type numeric(16, 4);
alter table public.sale_items alter column unit_price type numeric(16, 4);

create or replace function private.calculate_product_price() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_percent numeric;
begin
  if auth.uid() is not null and not public.is_super_admin()
    and new.business_id is distinct from public.current_business_id() then raise exception 'UNAUTHORIZED'; end if;
  if new.pricing_mode = 'individual' then
    v_percent := new.markup_percent;
    if v_percent is null or v_percent < 0 or v_percent > 10000 then raise exception 'INVALID_MARKUP'; end if;
  elsif new.pricing_mode = 'global' then
    select global_markup_percent into v_percent from public.businesses
    where id = new.business_id for share;
    if not found or v_percent is null then raise exception 'GLOBAL_MARKUP_NOT_CONFIGURED'; end if;
  end if;
  if new.pricing_mode in ('individual', 'global') then
    new.sale_price := round(new.cost_price * (1 + v_percent / 100), 4);
  end if;
  return new;
end; $$;

create trigger products_calculate_price
before insert or update of cost_price, sale_price, pricing_mode, markup_percent, business_id
on public.products for each row execute function private.calculate_product_price();

-- Serialize prices as text so that point-of-sale clients retain all decimal digits.
do $$
declare
  v_definition text;
  v_updated text;
begin
  v_definition := pg_get_functiondef('private.seller_pos_data()'::regprocedure);
  v_updated := replace(v_definition, $old$'sale_price',p.sale_price,$old$, $new$'sale_price',p.sale_price::text,$new$);
  if v_updated = v_definition then raise exception 'SELLER_POS_PRICE_SHAPE_CHANGED'; end if;
  v_definition := replace(v_updated, $old$'sale_price',ppr.sale_price,$old$, $new$'sale_price',ppr.sale_price::text,$new$);
  if v_definition = v_updated then raise exception 'SELLER_POS_PRESENTATION_PRICE_SHAPE_CHANGED'; end if;
  execute v_definition;

  v_definition := pg_get_functiondef('private.seller_sales(timestamptz,timestamptz,uuid)'::regprocedure);
  v_updated := replace(v_definition, $old$'unit_price',i.unit_price,$old$, $new$'unit_price',i.unit_price::text,$new$);
  if v_updated = v_definition then raise exception 'SELLER_SALES_PRICE_SHAPE_CHANGED'; end if;
  execute v_updated;
end;
$$;

notify pgrst, 'reload schema';

commit;
