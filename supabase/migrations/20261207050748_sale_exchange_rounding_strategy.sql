begin;

alter table public.sale_exchange_rates
  add column rounding_strategy text not null default 'total_nearest'
  check (rounding_strategy in ('total_nearest', 'item_ceil'));

-- Keep the previous rule for existing rows and older checkout clients.
create or replace function public.snapshot_sale_exchange_rates()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.sale_exchange_rates (
    sale_id, base_currency, quote_currency, rate, rounding_increment, source, effective_date,
    rounding_strategy
  )
  select
    new.id,
    b.currency_code,
    bc.currency_code,
    case
      when bc.rate_mode = 'manual' then bc.manual_rate
      else round(er.rate * (1 + bc.adjustment_percent / 100), 8)
    end,
    bc.rounding_increment,
    case
      when bc.rate_mode = 'manual' then 'MANUAL'
      else er.source
    end,
    case when bc.rate_mode = 'manual' then current_date else er.effective_date end,
    case when bc.currency_code = 'VES' and current_setting('monii.sale_rounding_strategy', true) = 'item_ceil'
      then 'item_ceil' else 'total_nearest' end
  from public.businesses b
  join public.business_currencies bc on bc.business_id = b.id and bc.is_enabled
  left join public.exchange_rates er
    on er.base_currency = b.currency_code
    and er.quote_currency = bc.currency_code
    and er.rate is not null
  where b.id = new.business_id
    and b.enable_multicurrency
    and b.currency_code = 'USD'
    and (
      (bc.rate_mode = 'manual' and bc.manual_rate is not null)
      or (bc.rate_mode = 'automatic' and er.rate is not null)
    );
  return new;
end;
$$;

create function private.confirm_pos_sale(
  p_items jsonb, p_payments jsonb, p_customer_id uuid, p_due_date date,
  p_discount numeric, p_note text, p_currency_code text, p_expected_rates jsonb
) returns uuid
language plpgsql security definer
set search_path = ''
set monii.sale_rounding_strategy = 'item_ceil'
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
    select 1 from jsonb_to_recordset(p_items) as item(product_id uuid, unit_price numeric)
    left join public.sale_items saved on saved.sale_id = v_sale_id and saved.product_id = item.product_id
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

  return v_sale_id;
end;
$$;

revoke all on function private.confirm_pos_sale(jsonb, jsonb, uuid, date, numeric, text, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function private.confirm_pos_sale(jsonb, jsonb, uuid, date, numeric, text, text, jsonb)
  to authenticated;

create function public.confirm_pos_sale(
  p_items jsonb, p_payments jsonb, p_customer_id uuid, p_due_date date,
  p_discount numeric, p_note text, p_currency_code text, p_expected_rates jsonb
) returns uuid language sql security invoker set search_path = '' as $$
  select private.confirm_pos_sale(p_items, p_payments, p_customer_id, p_due_date,
    p_discount, p_note, p_currency_code, p_expected_rates);
$$;
revoke all on function public.confirm_pos_sale(jsonb, jsonb, uuid, date, numeric, text, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.confirm_pos_sale(jsonb, jsonb, uuid, date, numeric, text, text, jsonb)
  to authenticated;

-- Accept backups made immediately before this additive schema change.
create function public.backup_schema_fingerprint(p_exclude_rounding_strategy boolean) returns text
language sql stable security invoker set search_path = '' as $$
  select md5(string_agg(c.table_name || '.' || c.column_name || ':' || c.udt_name,
    ',' order by c.table_name, c.ordinal_position))
  from information_schema.columns c where c.table_schema = 'public'
    and not (c.table_name = 'profiles' and c.column_name in ('can_discount', 'can_credit'))
    and not (p_exclude_rounding_strategy and c.table_name = 'sale_exchange_rates'
      and c.column_name = 'rounding_strategy')
    and c.table_name = any(array['businesses','profiles','categories','payment_methods','customers','products',
      'business_currencies','sales','sale_items','sale_payments','sale_exchange_rates','receivables',
      'receivable_payments','inventory_adjustments','audit_logs','exchange_rates','platform_settings']);
$$;

create or replace function public.backup_schema_fingerprint() returns text
language sql stable security invoker set search_path = '' as $$
  select public.backup_schema_fingerprint(false);
$$;

revoke all on function public.backup_schema_fingerprint(boolean) from public, anon, authenticated;
grant execute on function public.backup_schema_fingerprint(boolean) to service_role;

create or replace function public.backup_team_schema_versions() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'current', public.backup_schema_fingerprint(),
    'roundingPrevious', case when current_fingerprint = public.backup_schema_fingerprint(true) then current_fingerprint end,
    'previous', case when current_fingerprint = public.backup_schema_fingerprint(true) then previous_fingerprint end,
    'pricingLegacy', case when current_fingerprint = public.backup_schema_fingerprint(true) then pricing_legacy_fingerprint end
  )
  from private.team_backup_schema where id;
$$;

notify pgrst, 'reload schema';

commit;
