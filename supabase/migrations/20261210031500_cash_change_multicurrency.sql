begin;

set local lock_timeout = '5s';

alter table public.payment_methods
  add column cash_currency text
  check (cash_currency is null or cash_currency ~ '^[A-Z]{3}$');

alter table public.payment_methods
  add constraint payment_methods_cash_currency_requires_cash
  check (cash_currency is null or is_cash = true);

alter table public.sale_payments
  add column cash_due numeric(14,2);

update public.sale_payments
set cash_due = amount
where cash_received is not null and cash_due is null;

alter table public.sale_payments
  drop constraint sale_payments_cash_change_check;

alter table public.sale_payments
  add constraint sale_payments_cash_change_check check (
    (cash_received is null and change_given is null and cash_currency is null and cash_due is null)
    or (
      cash_received is not null and change_given is not null and cash_currency is not null and cash_due is not null
      and cash_currency ~ '^[A-Z]{3}$'
      and cash_due > 0 and cash_due < 1000000000000
      and cash_received >= cash_due and cash_received < 1000000000000
      and change_given = cash_received - cash_due
    )
  );

create function private.sale_cash_due(
  p_sale_id uuid,
  p_base_currency text,
  p_cash_currency text,
  p_amount numeric,
  p_payment_count integer
) returns numeric
language plpgsql
set search_path = ''
as $$
declare
  v_rate public.sale_exchange_rates%rowtype;
  v_discount numeric(14,2);
  v_rate_units numeric;
  v_inc_cents numeric;
  v_denom_2 numeric;
  v_denom_4 numeric;
  v_line_steps numeric;
  v_discount_steps numeric;
  v_steps numeric;
begin
  if p_cash_currency is null or p_cash_currency = p_base_currency then
    return round(p_amount, 2);
  end if;

  select * into v_rate
  from public.sale_exchange_rates
  where sale_id = p_sale_id and quote_currency = p_cash_currency;
  if not found then
    raise exception 'CASH_CURRENCY_UNAVAILABLE';
  end if;

  if v_rate.rounding_strategy = 'item_ceil' then
    v_rate_units := round(v_rate.rate * 100000000);
    v_inc_cents := round(v_rate.rounding_increment * 100);
    v_denom_2 := v_inc_cents * 100000000;
    v_denom_4 := v_inc_cents * 10000000000;

    if p_payment_count = 1 then
      select coalesce(sum(
        case
          when si.sale_unit in ('weight', 'liter') then
            div(round(si.subtotal * 100) * v_rate_units + v_denom_2 - 1, v_denom_2)
          else
            div(round(si.unit_price * 10000) * v_rate_units + v_denom_4 - 1, v_denom_4)
            * ((si.quantity / coalesce(si.units_per_presentation, 1))::numeric)
        end
      ), 0)
      into v_line_steps
      from public.sale_items si
      where si.sale_id = p_sale_id;

      select s.discount into v_discount from public.sales s where s.id = p_sale_id;
      v_discount_steps := div(round(coalesce(v_discount, 0) * 100) * v_rate_units + v_denom_2 - 1, v_denom_2);
      v_steps := greatest(0::numeric, v_line_steps - v_discount_steps);
    else
      v_steps := div(round(p_amount * 100) * v_rate_units + v_denom_2 - 1, v_denom_2);
    end if;

    return round((v_steps * v_inc_cents) / 100, 2);
  end if;

  return round(round((p_amount * v_rate.rate) / v_rate.rounding_increment, 0) * v_rate.rounding_increment, 2);
end;
$$;
revoke all on function private.sale_cash_due(uuid, text, text, numeric, integer) from public, anon, authenticated, service_role;

create function private.apply_sale_cash_payments(
  p_sale_id uuid,
  p_business_id uuid,
  p_base_currency text,
  p_payments jsonb
) returns void
language plpgsql
set search_path = ''
as $$
declare
  v_payment_count integer := jsonb_array_length(p_payments);
  v_row record;
  v_cash_currency text;
  v_cash_due numeric(14,2);
  v_cash_received numeric(14,2);
begin
  for v_row in
    select
      sp.id as sale_payment_id,
      sp.amount,
      pm.is_cash,
      pm.cash_currency as method_cash_currency,
      pay.cash_received,
      pay.cash_currency as requested_cash_currency
    from public.sale_payments sp
    join jsonb_to_recordset(p_payments) as pay(payment_method_id uuid, amount numeric, cash_received numeric, cash_currency text)
      on pay.payment_method_id = sp.payment_method_id
    join public.payment_methods pm
      on pm.id = sp.payment_method_id and pm.business_id = p_business_id
    where sp.sale_id = p_sale_id
  loop
    if not v_row.is_cash then
      if v_row.cash_received is not null or v_row.requested_cash_currency is not null then
        raise exception 'INVALID_CASH_PAYMENT';
      end if;
      continue;
    end if;

    v_cash_currency := coalesce(v_row.method_cash_currency, p_base_currency);
    if coalesce(v_row.requested_cash_currency, p_base_currency) is distinct from v_cash_currency then
      raise exception 'INVALID_CASH_PAYMENT';
    end if;

    v_cash_due := private.sale_cash_due(p_sale_id, p_base_currency, v_cash_currency, v_row.amount, v_payment_count);
    if v_cash_due is null or v_cash_due <= 0 or v_cash_due >= 1000000000000 then
      raise exception 'INVALID_CASH_PAYMENT';
    end if;

    v_cash_received := coalesce(v_row.cash_received, v_cash_due);
    if v_cash_received < v_cash_due or v_cash_received >= 1000000000000 or v_cash_received <> round(v_cash_received, 2) then
      raise exception 'INVALID_CASH_PAYMENT';
    end if;

    update public.sale_payments
    set cash_due = v_cash_due,
        cash_received = v_cash_received,
        change_given = v_cash_received - v_cash_due,
        cash_currency = v_cash_currency
    where id = v_row.sale_payment_id;
  end loop;
end;
$$;
revoke all on function private.apply_sale_cash_payments(uuid, uuid, text, jsonb) from public, anon, authenticated, service_role;

create function private.confirm_cash_sale_core(
  p_items jsonb, p_payments jsonb, p_customer_id uuid,
  p_discount numeric, p_note text, p_currency_code text, p_apply_cash boolean
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid;
  v_currency text;
  v_sale_id uuid;
begin
  v_business_id := private.require_sale_access(p_discount, false);
  select currency_code into v_currency from public.businesses where id = v_business_id;
  if p_currency_code is distinct from v_currency then raise exception 'SALE_CURRENCY_CHANGED'; end if;
  if jsonb_typeof(p_payments) is distinct from 'array' then raise exception 'PAYMENT_REQUIRED'; end if;
  if jsonb_array_length(p_payments) not between 1 and 5 then raise exception 'INVALID_PAYMENT_AMOUNT'; end if;

  -- Keep the method classification and cash currency stable until payment details are stored.
  perform pm.id from public.payment_methods pm
  join jsonb_to_recordset(p_payments) as pay(payment_method_id uuid) on pay.payment_method_id = pm.id
  where pm.business_id = v_business_id
  order by pm.id for share of pm;

  if exists (
    select 1
    from jsonb_to_recordset(p_payments) as pay(payment_method_id uuid, amount numeric, cash_received numeric, cash_currency text)
    left join public.payment_methods pm on pm.id = pay.payment_method_id and pm.business_id = v_business_id and pm.is_active
    where pm.id is null or pay.amount is null or pay.amount <= 0 or pay.amount >= 1000000000000
      or pay.amount <> round(pay.amount, 2)
      or (pay.cash_currency is not null and (not pm.is_cash or pay.cash_currency !~ '^[A-Z]{3}$'))
      or (pay.cash_received is not null and (
        not pm.is_cash or pay.cash_received <= 0 or pay.cash_received >= 1000000000000
        or pay.cash_received <> round(pay.cash_received, 2)
      ))
  ) then raise exception 'INVALID_CASH_PAYMENT'; end if;

  v_sale_id := public.confirm_sale_v3(p_items, p_payments, p_customer_id, p_discount, p_note);

  if p_apply_cash then
    perform private.apply_sale_cash_payments(v_sale_id, v_business_id, v_currency, p_payments);
  end if;

  return v_sale_id;
end;
$$;
revoke all on function private.confirm_cash_sale_core(jsonb, jsonb, uuid, numeric, text, text, boolean) from public, anon, authenticated, service_role;

create or replace function private.confirm_sale_v4(
  p_items jsonb, p_payments jsonb, p_customer_id uuid,
  p_discount numeric, p_note text, p_currency_code text
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  return private.confirm_cash_sale_core(p_items, p_payments, p_customer_id, p_discount, p_note, p_currency_code, true);
end;
$$;

create or replace function private.confirm_pos_sale(
  p_items jsonb, p_payments jsonb, p_customer_id uuid, p_due_date date,
  p_discount numeric, p_note text, p_currency_code text, p_expected_rates jsonb
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid;
  v_currency text;
  v_sale_id uuid;
begin
  v_business_id := private.require_sale_access(p_discount, p_due_date is not null);
  select currency_code into v_currency from public.businesses where id = v_business_id;
  if p_due_date is null then
    v_sale_id := private.confirm_cash_sale_core(p_items, p_payments, p_customer_id, p_discount, p_note, p_currency_code, false);
  else
    v_sale_id := public.confirm_credit_sale(p_items, p_customer_id, p_due_date, p_discount, p_note);
  end if;

  if not exists (
    select 1 from public.sales where id = v_sale_id and business_id = v_business_id and created_by = auth.uid()
  ) then raise exception 'UNAUTHORIZED'; end if;

  -- Refuse a checkout whose displayed rates or prices changed before confirmation.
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

  update public.sale_exchange_rates
  set rounding_strategy = 'item_ceil'
  where sale_id = v_sale_id and quote_currency = 'VES';

  if p_due_date is null then
    perform private.apply_sale_cash_payments(v_sale_id, v_business_id, v_currency, p_payments);
  end if;

  return v_sale_id;
end;
$$;

do $$
declare
  v_definition text;
  v_updated text;
begin
  v_definition := pg_get_functiondef('private.seller_pos_data()'::regprocedure);
  v_updated := replace(v_definition, $old$'display_order',display_order,'is_cash',is_cash)$old$,
    $new$'display_order',display_order,'is_cash',is_cash,'cash_currency',cash_currency)$new$);
  if v_updated = v_definition then raise exception 'SELLER_POS_SHAPE_CHANGED'; end if;
  execute v_updated;

  v_definition := pg_get_functiondef('private.seller_sales(timestamptz,timestamptz,uuid)'::regprocedure);
  v_updated := replace(v_definition,
    $old$'amount',amount,'cash_received',cash_received,'change_given',change_given,'cash_currency',cash_currency)) from public.sale_payments$old$,
    $new$'amount',amount,'cash_due',cash_due,'cash_received',cash_received,'change_given',change_given,'cash_currency',cash_currency)) from public.sale_payments$new$);
  if v_updated = v_definition then raise exception 'SELLER_SALES_SHAPE_CHANGED'; end if;
  execute v_updated;
end;
$$;

-- Earlier fingerprints continue to match backups created before cash_currency and cash_due.
create function private.backup_schema_with_cash_currency(
  p_skip_rounding boolean,
  p_skip_presentations boolean,
  p_skip_suppliers boolean,
  p_skip_cash_currency boolean
) returns text
language sql stable security invoker set search_path = '' as $$
  select md5(string_agg(c.table_name || '.' || c.column_name || ':' || c.udt_name,
    ',' order by c.table_name, c.ordinal_position))
  from information_schema.columns c where c.table_schema = 'public'
    and not (c.table_name = 'profiles' and c.column_name in ('can_discount','can_credit'))
    and not (p_skip_rounding and c.table_name = 'sale_exchange_rates' and c.column_name = 'rounding_strategy')
    and not (p_skip_presentations and (c.table_name = 'product_presentations'
      or (c.table_name = 'sale_items' and c.column_name in ('presentation_id','presentation_name','units_per_presentation'))))
    and not (p_skip_suppliers and (c.table_name in ('suppliers','purchases','purchase_items','payables','payable_payments')
      or (c.table_name = 'businesses' and c.column_name = 'enable_suppliers')
      or (c.table_name = 'products' and c.column_name = 'supplier_id')))
    and not (p_skip_cash_currency and (
      (c.table_name = 'payment_methods' and c.column_name = 'cash_currency')
      or (c.table_name = 'sale_payments' and c.column_name = 'cash_due')
    ))
    and c.table_name = any(array['businesses','profiles','categories','payment_methods','customers','products',
      'product_presentations','business_currencies','sales','sale_items','sale_payments','sale_exchange_rates',
      'receivables','receivable_payments','inventory_adjustments','audit_logs','exchange_rates','platform_settings',
      'suppliers','purchases','purchase_items','payables','payable_payments']);
$$;
revoke all on function private.backup_schema_with_cash_currency(boolean, boolean, boolean, boolean) from public, anon, authenticated, service_role;
grant execute on function private.backup_schema_with_cash_currency(boolean, boolean, boolean, boolean) to service_role;

create or replace function private.backup_schema_with_suppliers(
  p_skip_rounding boolean, p_skip_presentations boolean, p_skip_suppliers boolean
) returns text language sql stable security invoker set search_path = '' as $$
  select private.backup_schema_with_cash_currency(p_skip_rounding, p_skip_presentations, p_skip_suppliers, true);
$$;

create or replace function public.backup_schema_fingerprint(p_exclude_rounding_strategy boolean) returns text
language sql stable security invoker set search_path = '' as $$
  select private.backup_schema_with_cash_currency(p_exclude_rounding_strategy, false, false, false);
$$;

create or replace function public.backup_team_schema_versions() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'current', public.backup_schema_fingerprint(),
    'cashCurrencyPrevious', private.backup_schema_with_suppliers(false, false, false),
    'supplierPrevious', private.backup_schema_with_presentations(false, false),
    'presentationPrevious', private.backup_schema_with_presentations(false, true),
    'roundingPrevious', case when current_fingerprint = private.backup_schema_with_presentations(true, true) then current_fingerprint end,
    'previous', case when current_fingerprint = private.backup_schema_with_presentations(true, true) then previous_fingerprint end,
    'pricingLegacy', case when current_fingerprint = private.backup_schema_with_presentations(true, true) then pricing_legacy_fingerprint end
  ) from private.team_backup_schema where id;
$$;

notify pgrst, 'reload schema';
commit;
