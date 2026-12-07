begin;

set local lock_timeout = '5s';

alter table public.products
  add constraint products_id_business_key unique (id, business_id);

create table public.product_presentations (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null,
  business_id uuid not null,
  name text not null check (char_length(trim(name)) between 1 and 80),
  units_per_presentation integer not null check (units_per_presentation >= 2),
  sale_price numeric(14,2) not null check (sale_price >= 0),
  barcode text check (barcode is null or char_length(trim(barcode)) between 1 and 80),
  constraint product_presentations_product_fk foreign key (product_id, business_id)
    references public.products(id, business_id) on delete cascade
);
create unique index product_presentations_name_key
  on public.product_presentations(product_id, lower(trim(name)));
create unique index product_presentations_barcode_key
  on public.product_presentations(business_id, lower(trim(barcode))) where barcode is not null;

create index product_presentations_business_idx on public.product_presentations(business_id);

alter table public.product_presentations enable row level security;
revoke all on public.product_presentations from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.product_presentations to authenticated, service_role;
create policy product_presentations_owner on public.product_presentations
  for all to authenticated
  using (business_id = (select public.current_business_id()))
  with check (business_id = (select public.current_business_id()));
create trigger backup_guard_writes before insert or update or delete on public.product_presentations
  for each statement execute function public.backup_guard_writes();

-- Receipts retain the sold name, factor and price even after a presentation
-- changes. Existing quantity continues to be stock units (grams for weight).
alter table public.sale_items
  add column presentation_id uuid,
  add column presentation_name text,
  add column units_per_presentation integer,
  add constraint sale_items_presentation_shape check (
    (presentation_id is null and presentation_name is null and units_per_presentation is null)
    or (presentation_id is not null and presentation_name is not null and units_per_presentation is not null
      and sale_unit = 'unit' and units_per_presentation >= 2
      and char_length(trim(presentation_name)) between 1 and 80
      and quantity % nullif(units_per_presentation, 0) = 0)
  );

create function private.check_catalog_barcode() returns trigger
language plpgsql set search_path = '' as $$
declare v_code text;
begin
  if tg_table_name = 'products' then
    v_code := lower(trim(new.sku));
  else
    if not exists (
      select 1 from public.products where id = new.product_id and business_id = new.business_id and sale_unit = 'unit'
    ) then raise exception 'PRESENTATIONS_REQUIRE_UNIT_PRODUCT'; end if;
    v_code := lower(trim(new.barcode));
  end if;
  if v_code is null or v_code = '' then return new; end if;

  -- Serialize checks of a code across products and presentations.
  perform pg_advisory_xact_lock(hashtextextended(new.business_id::text || ':' || v_code, 1));
  if tg_table_name = 'products' then
    if exists (select 1 from public.product_presentations
      where business_id = new.business_id and lower(trim(barcode)) = v_code)
    then raise exception 'CATALOG_BARCODE_IN_USE'; end if;
  elsif exists (select 1 from public.products
    where business_id = new.business_id and lower(trim(sku)) = v_code)
  then raise exception 'CATALOG_BARCODE_IN_USE'; end if;
  return new;
end;
$$;
revoke all on function private.check_catalog_barcode() from public, anon, authenticated, service_role;
create trigger products_check_presentation_barcode before insert or update of sku, business_id on public.products
  for each row execute function private.check_catalog_barcode();
create trigger presentations_check_barcode before insert or update of barcode, product_id, business_id on public.product_presentations
  for each row execute function private.check_catalog_barcode();

create function private.resolve_sale_lines(p_items jsonb, p_business_id uuid, p_use_stock boolean)
returns setof public.sale_items language plpgsql set search_path = '' as $$
declare
  v_item jsonb;
  v_product public.products%rowtype;
  v_presentation public.product_presentations%rowtype;
  v_line public.sale_items%rowtype;
  v_count integer;
  v_factor integer;
  v_quantity bigint;
  v_reserved bigint := 0;
  v_last_product uuid;
  v_divisor integer;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0
    then raise exception 'EMPTY_SALE'; end if;
  if jsonb_array_length(p_items) > 100 then raise exception 'TOO_MANY_ITEMS'; end if;
  if exists (
    select 1 from jsonb_to_recordset(p_items) as item(product_id uuid, presentation_id uuid)
    group by product_id, presentation_id having count(*) > 1
  ) then raise exception 'DUPLICATE_PRODUCT'; end if;

  for v_item in select value from jsonb_array_elements(p_items) order by (value->>'product_id')::uuid, (value->>'presentation_id')::uuid
  loop
    v_count := (v_item->>'quantity')::integer;
    if v_count is null or v_count <= 0 then raise exception 'INVALID_QUANTITY'; end if;
    select * into v_product from public.products
      where id = (v_item->>'product_id')::uuid and business_id = p_business_id and is_active for update;
    if not found then raise exception 'PRODUCT_NOT_AVAILABLE'; end if;
    if v_item ? 'sale_unit' and v_item->>'sale_unit' is distinct from v_product.sale_unit
      then raise exception 'SALE_UNIT_CHANGED'; end if;

    v_line.presentation_id := (v_item->>'presentation_id')::uuid;
    v_line.presentation_name := null;
    v_line.units_per_presentation := null;
    v_line.unit_price := v_product.sale_price;
    v_line.product_sku := v_product.sku;
    v_factor := 1;
    if v_line.presentation_id is not null then
      select * into v_presentation from public.product_presentations
        where id = v_line.presentation_id and product_id = v_product.id and business_id = p_business_id for share;
      if not found or v_product.sale_unit <> 'unit'
        or v_presentation.units_per_presentation is distinct from (v_item->>'units_per_presentation')::integer
        then raise exception 'PRESENTATION_CHANGED'; end if;
      v_factor := v_presentation.units_per_presentation;
      v_line.presentation_name := v_presentation.name;
      v_line.units_per_presentation := v_factor;
      v_line.unit_price := v_presentation.sale_price;
      v_line.product_sku := coalesce(v_presentation.barcode, v_product.sku);
    end if;

    v_quantity := v_count::bigint * v_factor;
    if v_quantity > 2147483647 then raise exception 'INVALID_QUANTITY'; end if;
    if v_last_product is distinct from v_product.id then
      v_reserved := 0;
      v_last_product := v_product.id;
    end if;
    v_reserved := v_reserved + v_quantity;
    if p_use_stock and v_reserved > v_product.stock_quantity
      then raise exception 'INSUFFICIENT_STOCK:%', v_product.name; end if;

    v_divisor := case when v_product.sale_unit = 'weight' then 1000 else 1 end;
    v_line.product_id := v_product.id;
    v_line.product_name := v_product.name;
    select name into v_line.category_name from public.categories where id = v_product.category_id;
    v_line.quantity := v_quantity;
    v_line.sale_unit := v_product.sale_unit;
    v_line.unit_cost := v_product.cost_price;
    v_line.subtotal := round(v_line.unit_price * v_count / v_divisor, 2);
    v_line.gross_profit := v_line.subtotal - round(v_line.unit_cost * v_quantity / v_divisor, 2);
    return next v_line;
  end loop;
end;
$$;
revoke all on function private.resolve_sale_lines(jsonb, uuid, boolean) from public, anon, authenticated, service_role;

create function private.write_sale_lines(p_sale_id uuid, p_lines public.sale_items[], p_use_stock boolean)
returns void language plpgsql set search_path = '' as $$
begin
  insert into public.sale_items (sale_id, product_id, product_name, product_sku, category_name,
    quantity, sale_unit, unit_cost, unit_price, subtotal, gross_profit, presentation_id, presentation_name, units_per_presentation)
  select p_sale_id, line.product_id, line.product_name, line.product_sku, line.category_name,
    line.quantity, line.sale_unit, line.unit_cost, line.unit_price, line.subtotal, line.gross_profit,
    line.presentation_id, line.presentation_name, line.units_per_presentation
  from unnest(p_lines) line;

  if p_use_stock then
    update public.products p set stock_quantity = p.stock_quantity - consumed.quantity
    from (select line.product_id, sum(line.quantity)::integer as quantity from unnest(p_lines) line group by line.product_id) consumed
    where p.id = consumed.product_id;
  end if;
end;
$$;
revoke all on function private.write_sale_lines(uuid, public.sale_items[], boolean) from public, anon, authenticated, service_role;

create or replace function public.confirm_sale(
  p_items jsonb,
  p_payment_method_id uuid,
  p_discount numeric default 0,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_business public.businesses%rowtype;
  v_payment_name text;
  v_sale_id uuid;
  v_sale_number bigint;
  v_subtotal numeric(14,2) := 0;
  v_total_cost numeric(14,2) := 0;
  v_lines public.sale_items[];
begin
  perform private.require_sale_access(p_discount, false);
  select b.* into v_business
  from public.profiles p
  join public.businesses b on b.id = p.business_id
  where p.id = v_user_id and p.role in ('owner', 'seller')
    and p.status = 'active' and b.status = 'active';
  if v_business.id is null then raise exception 'UNAUTHORIZED'; end if;
  if coalesce(p_discount, 0) < 0 then raise exception 'INVALID_DISCOUNT'; end if;
  if not v_business.allow_discounts and coalesce(p_discount, 0) > 0 then raise exception 'DISCOUNTS_DISABLED'; end if;
  if not v_business.allow_sale_notes and char_length(trim(coalesce(p_note, ''))) > 0 then raise exception 'SALE_NOTES_DISABLED'; end if;

  select pm.name into v_payment_name from public.payment_methods pm
  where pm.id = p_payment_method_id and pm.business_id = v_business.id and pm.is_active;
  if v_payment_name is null then raise exception 'INVALID_PAYMENT_METHOD'; end if;

  select array_agg(line), sum(line.subtotal), sum(line.subtotal - line.gross_profit)
    into v_lines, v_subtotal, v_total_cost
  from private.resolve_sale_lines(p_items, v_business.id, v_business.use_stock) line;

  if p_discount > v_subtotal then raise exception 'DISCOUNT_EXCEEDS_SUBTOTAL'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_business.id::text, 0));
  select coalesce(max(s.sale_number), 0) + 1 into v_sale_number
  from public.sales s where s.business_id = v_business.id;

  insert into public.sales (
    business_id, sale_number, subtotal, discount, total, total_cost,
    gross_profit, payment_method_id, payment_method_name, note, created_by,
    stock_applied
  ) values (
    v_business.id, v_sale_number, v_subtotal, p_discount,
    v_subtotal - p_discount, v_total_cost,
    v_subtotal - p_discount - v_total_cost,
    p_payment_method_id, v_payment_name,
    case when v_business.allow_sale_notes then nullif(trim(p_note), '') else null end,
    v_user_id, v_business.use_stock
  ) returning id into v_sale_id;

  perform private.write_sale_lines(v_sale_id, v_lines, v_business.use_stock);

  insert into public.audit_logs (
    business_id, actor_user_id, action, entity_type, entity_id, after_data
  ) values (
    v_business.id, v_user_id, 'sale.created', 'sale', v_sale_id::text,
    jsonb_build_object('sale_number', v_sale_number, 'total', v_subtotal - p_discount)
  );
  return v_sale_id;
end;
$$;

create or replace function public.confirm_credit_sale(
  p_items jsonb, p_customer_id uuid, p_due_date date,
  p_discount numeric default 0, p_note text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := auth.uid();
  v_business public.businesses%rowtype;
  v_customer public.customers%rowtype;
  v_sale_id uuid; v_sale_number bigint;
  v_subtotal numeric(14,2) := 0; v_total_cost numeric(14,2) := 0;
  v_lines public.sale_items[]; v_total numeric(14,2);
begin
  perform private.require_sale_access(p_discount, true);
  select b.* into v_business from public.profiles p join public.businesses b on b.id = p.business_id
  where p.id = v_user_id and p.role in ('owner', 'seller') and p.status = 'active' and b.status = 'active';
  if v_business.id is null then raise exception 'UNAUTHORIZED'; end if;
  if not v_business.enable_customers or not v_business.enable_credits then raise exception 'CREDITS_DISABLED'; end if;
  select * into v_customer from public.customers where id = p_customer_id and business_id = v_business.id and is_active;
  if v_customer.id is null then raise exception 'INVALID_CUSTOMER'; end if;
  if p_due_date is null or p_due_date < current_date then raise exception 'INVALID_DUE_DATE'; end if;
  if coalesce(p_discount, 0) < 0 then raise exception 'INVALID_DISCOUNT'; end if;
  if not v_business.allow_discounts and coalesce(p_discount, 0) > 0 then raise exception 'DISCOUNTS_DISABLED'; end if;
  if not v_business.allow_sale_notes and char_length(trim(coalesce(p_note, ''))) > 0 then raise exception 'SALE_NOTES_DISABLED'; end if;
  select array_agg(line), sum(line.subtotal), sum(line.subtotal - line.gross_profit)
    into v_lines, v_subtotal, v_total_cost
  from private.resolve_sale_lines(p_items, v_business.id, v_business.use_stock) line;

  if p_discount > v_subtotal then raise exception 'DISCOUNT_EXCEEDS_SUBTOTAL'; end if;
  v_total := v_subtotal - p_discount;
  if v_total <= 0 then raise exception 'INVALID_CREDIT_TOTAL'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_business.id::text, 0));
  select coalesce(max(s.sale_number), 0) + 1 into v_sale_number from public.sales s where s.business_id = v_business.id;
  insert into public.sales (business_id, sale_number, subtotal, discount, total, total_cost, gross_profit,
    payment_method_id, payment_method_name, note, created_by, stock_applied, customer_id, customer_name)
  values (v_business.id, v_sale_number, v_subtotal, p_discount, v_total, v_total_cost, v_total - v_total_cost,
    null, 'Crédito', case when v_business.allow_sale_notes then nullif(trim(p_note), '') else null end,
    v_user_id, v_business.use_stock, v_customer.id, v_customer.name) returning id into v_sale_id;
  perform private.write_sale_lines(v_sale_id, v_lines, v_business.use_stock);

  insert into public.receivables (business_id, customer_id, sale_id, description, original_amount, balance, due_date, created_by)
  values (v_business.id, v_customer.id, v_sale_id, 'Venta #' || v_sale_number, v_total, v_total, p_due_date, v_user_id);
  insert into public.audit_logs (business_id, actor_user_id, action, entity_type, entity_id, after_data)
  values (v_business.id, v_user_id, 'sale.credit_created', 'sale', v_sale_id::text,
    jsonb_build_object('sale_number', v_sale_number, 'total', v_total, 'customer_id', v_customer.id, 'due_date', p_due_date));
  return v_sale_id;
end; $$;

create or replace function private.confirm_pos_sale(
  p_items jsonb, p_payments jsonb, p_customer_id uuid, p_due_date date,
  p_discount numeric, p_note text, p_currency_code text, p_expected_rates jsonb
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_business_id uuid;
  v_sale_id uuid;
begin
  v_business_id := private.require_sale_access(p_discount, p_due_date is not null);
  if p_due_date is null then
    v_sale_id := private.confirm_sale_v4(p_items, p_payments, p_customer_id, p_discount, p_note, p_currency_code);
  else
    v_sale_id := public.confirm_credit_sale(p_items, p_customer_id, p_due_date, p_discount, p_note);
  end if;

  if not exists (
    select 1 from public.sales where id = v_sale_id and business_id = v_business_id and created_by = auth.uid()
  ) then raise exception 'UNAUTHORIZED'; end if;

  -- Refuse a checkout whose displayed rates or prices changed before confirmation.
  -- Raising here rolls back the sale, inventory, payments and rate snapshot.
  if exists (
    select 1 from jsonb_to_recordset(p_items) as item(product_id uuid, presentation_id uuid, unit_price numeric)
    left join public.sale_items saved on saved.sale_id = v_sale_id and saved.product_id = item.product_id
      and saved.presentation_id is not distinct from item.presentation_id
    where item.unit_price is distinct from saved.unit_price
  ) then raise exception 'SALE_PRICE_CHANGED'; end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_expected_rates)
        as expected(currency text, rate double precision, increment double precision)
    full join (
      select quote_currency, rate, rounding_increment
      from public.sale_exchange_rates where sale_id = v_sale_id
    ) saved on saved.quote_currency = expected.currency
    where saved.quote_currency is null or expected.currency is null
      or saved.rate::double precision is distinct from expected.rate
      or saved.rounding_increment::double precision is distinct from expected.increment
  ) then raise exception 'SALE_RATE_CHANGED'; end if;

  -- The sale and its historical conversion rule are committed together.
  -- Existing sales and older checkout clients retain the column default.
  update public.sale_exchange_rates
  set rounding_strategy = 'item_ceil'
  where sale_id = v_sale_id and quote_currency = 'VES';

  return v_sale_id;
end;
$$;

-- Use the same stock lock and audit path as a manual adjustment.
create function private.restock_product_presentation(
  p_product_id uuid, p_presentation_id uuid, p_expected_factor integer, p_count integer, p_reason text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_business uuid := public.current_business_id();
  v_stock integer;
  v_factor integer;
  v_new_quantity bigint;
  v_audited_adjustment boolean;
begin
  if v_business is null or not private.business_session_active() then raise exception 'UNAUTHORIZED'; end if;
  if p_count is null or p_count <= 0 or char_length(trim(coalesce(p_reason, ''))) not between 3 and 250
    then raise exception 'INVALID_ADJUSTMENT'; end if;
  select enable_stock_adjustments into v_audited_adjustment from public.businesses
    where id = v_business and use_stock;
  if not found then raise exception 'STOCK_ADJUSTMENTS_DISABLED'; end if;
  select stock_quantity into v_stock from public.products
    where id = p_product_id and business_id = v_business and sale_unit = 'unit' for update;
  if not found then raise exception 'PRODUCT_NOT_FOUND'; end if;
  v_factor := 1;
  if p_presentation_id is not null then
    select units_per_presentation into v_factor from public.product_presentations
      where id = p_presentation_id and product_id = p_product_id and business_id = v_business for share;
    if not found or p_expected_factor is distinct from v_factor then raise exception 'PRESENTATION_CHANGED'; end if;
  end if;
  v_new_quantity := v_stock + p_count::bigint * v_factor;
  if v_new_quantity > 2147483647 then raise exception 'INVALID_ADJUSTMENT'; end if;
  if v_audited_adjustment then
    return public.adjust_product_stock(p_product_id, v_new_quantity::integer, p_reason);
  end if;

  -- Owners can already edit stock directly when adjustment history is disabled.
  update public.products set stock_quantity = v_new_quantity::integer where id = p_product_id;
  insert into public.audit_logs (business_id, actor_user_id, action, entity_type, entity_id, after_data)
  values (v_business, auth.uid(), 'product.stock_updated', 'product', p_product_id::text,
    jsonb_build_object('previous', v_stock, 'new', v_new_quantity, 'reason', trim(p_reason)));
  return p_product_id;
end;
$$;
revoke all on function private.restock_product_presentation(uuid, uuid, integer, integer, text) from public, anon, authenticated, service_role;
grant execute on function private.restock_product_presentation(uuid, uuid, integer, integer, text) to authenticated;

create function public.restock_product_presentation(
  p_product_id uuid, p_presentation_id uuid, p_expected_factor integer, p_count integer, p_reason text
) returns uuid language sql security invoker set search_path = '' as $$
  select private.restock_product_presentation(p_product_id, p_presentation_id, p_expected_factor, p_count, p_reason);
$$;
revoke all on function public.restock_product_presentation(uuid, uuid, integer, integer, text) from public, anon, authenticated, service_role;
grant execute on function public.restock_product_presentation(uuid, uuid, integer, integer, text) to authenticated;

do $$
declare
  v_definition text;
  v_updated text;
begin
  v_definition := pg_get_functiondef('private.seller_pos_data()'::regprocedure);
  v_updated := replace(v_definition, $old$'categories',case$old$,
    $new$'product_presentations',coalesce((select jsonb_agg(jsonb_build_object(
       'id',ppr.id,'name',ppr.name,'units_per_presentation',ppr.units_per_presentation,
       'sale_price',ppr.sale_price,'barcode',ppr.barcode) order by ppr.units_per_presentation,ppr.name)
       from public.product_presentations ppr where ppr.product_id=p.id and ppr.business_id=v_id),'[]'::jsonb),
      'categories',case$new$);
  if v_updated = v_definition then raise exception 'SELLER_POS_SHAPE_CHANGED'; end if;
  execute v_updated;

  v_definition := pg_get_functiondef('private.seller_sales(timestamptz,timestamptz,uuid)'::regprocedure);
  v_updated := replace(v_definition, $old$'subtotal',i.subtotal)) from public.sale_items$old$,
    $new$'subtotal',i.subtotal,'presentation_id',i.presentation_id,'presentation_name',i.presentation_name,
      'units_per_presentation',i.units_per_presentation)) from public.sale_items$new$);
  if v_updated = v_definition then raise exception 'SELLER_SALES_SHAPE_CHANGED'; end if;
  execute v_updated;
end;
$$;

-- Keep the backup engine and the earlier fingerprint adapters in sync.
create function private.backup_schema_with_presentations(p_skip_rounding boolean, p_skip_presentations boolean) returns text
language sql stable security invoker set search_path = '' as $$
  select md5(string_agg(c.table_name || '.' || c.column_name || ':' || c.udt_name,
    ',' order by c.table_name, c.ordinal_position))
  from information_schema.columns c where c.table_schema = 'public'
    and not (c.table_name = 'profiles' and c.column_name in ('can_discount','can_credit'))
    and not (p_skip_rounding and c.table_name = 'sale_exchange_rates' and c.column_name = 'rounding_strategy')
    and not (p_skip_presentations and (c.table_name = 'product_presentations'
      or (c.table_name = 'sale_items' and c.column_name in ('presentation_id','presentation_name','units_per_presentation'))))
    and c.table_name = any(array['businesses','profiles','categories','payment_methods','customers','products',
      'product_presentations','business_currencies','sales','sale_items','sale_payments','sale_exchange_rates',
      'receivables','receivable_payments','inventory_adjustments','audit_logs','exchange_rates','platform_settings']);
$$;
revoke all on function private.backup_schema_with_presentations(boolean, boolean) from public, anon, authenticated, service_role;
grant execute on function private.backup_schema_with_presentations(boolean, boolean) to service_role;

create or replace function public.backup_schema_fingerprint(p_exclude_rounding_strategy boolean) returns text
language sql stable security invoker set search_path = '' as $$
  select private.backup_schema_with_presentations(p_exclude_rounding_strategy, false);
$$;

create or replace function public.backup_team_schema_versions() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'current', public.backup_schema_fingerprint(),
    'presentationPrevious', private.backup_schema_with_presentations(false, true),
    'roundingPrevious', case when current_fingerprint = private.backup_schema_with_presentations(true, true) then current_fingerprint end,
    'previous', case when current_fingerprint = private.backup_schema_with_presentations(true, true) then previous_fingerprint end,
    'pricingLegacy', case when current_fingerprint = private.backup_schema_with_presentations(true, true) then pricing_legacy_fingerprint end
  )
  from private.team_backup_schema where id;
$$;

do $$
declare
  v_definition text;
  v_updated text;
begin
  v_definition := pg_get_functiondef('public.export_business_backup(uuid,uuid)'::regprocedure);
  v_updated := replace(v_definition, $old$'customers','products',$old$, $new$'customers','products','product_presentations',$new$);
  if v_updated = v_definition then raise exception 'BACKUP_EXPORT_SHAPE_CHANGED'; end if;
  execute v_updated;

  v_definition := pg_get_functiondef('public.restore_business_backup(uuid,uuid,uuid,uuid,jsonb)'::regprocedure);
  v_updated := replace(v_definition, $old$'customers','products',$old$, $new$'customers','products','product_presentations',$new$);
  if v_updated = v_definition then raise exception 'BACKUP_RESTORE_SHAPE_CHANGED'; end if;
  v_definition := replace(v_updated, $old$'sale_items','sales','products','categories'$old$,
    $new$'sale_items','sales','product_presentations','products','categories'$new$);
  if v_definition = v_updated then raise exception 'BACKUP_RESTORE_ORDER_CHANGED'; end if;
  execute v_definition;
end;
$$;

notify pgrst, 'reload schema';
commit;
