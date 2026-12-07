begin;

alter table public.payment_methods add column is_cash boolean not null default false;
update public.payment_methods set is_cash = true where lower(trim(name)) = 'efectivo';

alter table public.sale_payments
  add column cash_received numeric(14,2),
  add column change_given numeric(14,2),
  add column cash_currency text,
  add constraint sale_payments_cash_change_check check (
    (cash_received is null and change_given is null and cash_currency is null)
    or (cash_received is not null and change_given is not null and cash_currency is not null
      and cash_currency ~ '^[A-Z]{3}$'
      and cash_received >= amount and cash_received < 1000000000000
      and change_given = cash_received - amount)
  );

create function private.confirm_sale_v4(
  p_items jsonb, p_payments jsonb, p_customer_id uuid,
  p_discount numeric, p_note text, p_currency_code text
) returns uuid language plpgsql security definer set search_path = '' as $$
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

  -- Keep the method classification stable until the payment details are stored.
  perform pm.id from public.payment_methods pm
  join jsonb_to_recordset(p_payments) as pay(payment_method_id uuid) on pay.payment_method_id = pm.id
  where pm.business_id = v_business_id
  order by pm.id for share of pm;

  if exists (
    select 1 from jsonb_to_recordset(p_payments) as pay(payment_method_id uuid, amount numeric, cash_received numeric)
    left join public.payment_methods pm on pm.id = pay.payment_method_id and pm.business_id = v_business_id and pm.is_active
    where pm.id is null or pay.amount is null or pay.amount <= 0 or pay.amount >= 1000000000000
      or pay.amount <> round(pay.amount, 2)
      or (pay.cash_received is not null and (
        not pm.is_cash or pay.cash_received < pay.amount or pay.cash_received >= 1000000000000
        or pay.cash_received <> round(pay.cash_received, 2)
      ))
  ) then raise exception 'INVALID_CASH_PAYMENT'; end if;

  v_sale_id := public.confirm_sale_v3(p_items, p_payments, p_customer_id, p_discount, p_note);

  update public.sale_payments sp
  set cash_received = coalesce(pay.cash_received, sp.amount),
      change_given = coalesce(pay.cash_received, sp.amount) - sp.amount,
      cash_currency = v_currency
  from jsonb_to_recordset(p_payments) as pay(payment_method_id uuid, cash_received numeric)
  join public.payment_methods pm on pm.id = pay.payment_method_id and pm.business_id = v_business_id and pm.is_cash
  where sp.sale_id = v_sale_id and sp.payment_method_id = pm.id;
  return v_sale_id;
end;
$$;
revoke all on function private.confirm_sale_v4(jsonb, jsonb, uuid, numeric, text, text) from public, anon, authenticated, service_role;
grant execute on function private.confirm_sale_v4(jsonb, jsonb, uuid, numeric, text, text) to authenticated;

create function public.confirm_sale_v4(
  p_items jsonb, p_payments jsonb, p_customer_id uuid,
  p_discount numeric, p_note text, p_currency_code text
) returns uuid language sql security invoker set search_path = '' as $$
  select private.confirm_sale_v4(p_items, p_payments, p_customer_id, p_discount, p_note, p_currency_code);
$$;
revoke all on function public.confirm_sale_v4(jsonb, jsonb, uuid, numeric, text, text) from public, anon, authenticated, service_role;
grant execute on function public.confirm_sale_v4(jsonb, jsonb, uuid, numeric, text, text) to authenticated;

-- Extend the seller's existing allowlists without exposing full payment rows.
do $$
declare
  v_definition text;
  v_updated text;
begin
  v_definition := pg_get_functiondef('private.seller_pos_data()'::regprocedure);
  v_updated := replace(v_definition, '''display_order'',display_order)', '''display_order'',display_order,''is_cash'',is_cash)');
  if v_updated = v_definition then raise exception 'SELLER_POS_SHAPE_CHANGED'; end if;
  execute v_updated;

  v_definition := pg_get_functiondef('private.seller_sales(timestamptz,timestamptz,uuid)'::regprocedure);
  v_updated := replace(v_definition, '''amount'',amount)) from public.sale_payments',
    '''amount'',amount,''cash_received'',cash_received,''change_given'',change_given,''cash_currency'',cash_currency)) from public.sale_payments');
  if v_updated = v_definition then raise exception 'SELLER_SALES_SHAPE_CHANGED'; end if;
  execute v_updated;
end;
$$;

-- The current backup adapter can recognize the pre-change and pre-pricing schemas.
update private.team_backup_schema
set previous_fingerprint = current_fingerprint, current_fingerprint = public.backup_schema_fingerprint()
where id;

notify pgrst, 'reload schema';
commit;
