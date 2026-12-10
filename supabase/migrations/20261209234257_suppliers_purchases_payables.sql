begin;

alter table public.businesses add column enable_suppliers boolean not null default false;

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 160),
  contact_name text check (char_length(contact_name) <= 160),
  tax_id text check (char_length(tax_id) <= 80),
  phone text check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  email text check (char_length(email) <= 254),
  address text check (char_length(address) <= 500),
  notes text check (char_length(notes) <= 1000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, id)
);
create index suppliers_business_name_idx on public.suppliers(business_id, name, id);

alter table public.products
  add column supplier_id uuid,
  add constraint products_business_id_id_unique unique (business_id, id),
  add constraint products_supplier_fk foreign key (business_id, supplier_id)
    references public.suppliers(business_id, id);
create index products_business_supplier_idx on public.products(business_id, supplier_id) where supplier_id is not null;

create table public.purchases (
  id uuid primary key,
  business_id uuid not null references public.businesses(id) on delete cascade,
  supplier_id uuid not null,
  invoice_number text not null check (char_length(trim(invoice_number)) between 1 and 100),
  purchased_on date not null,
  payment_type text not null check (payment_type in ('cash', 'credit')),
  notes text check (char_length(notes) <= 1000),
  currency_code text not null check (char_length(currency_code) = 3),
  total numeric(16, 2) not null check (total >= 0 and total <> 'NaN'::numeric),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, supplier_id) references public.suppliers(business_id, id)
);
create unique index purchases_invoice_unique
  on public.purchases(business_id, supplier_id, lower(trim(invoice_number)));
create index purchases_business_date_idx on public.purchases(business_id, purchased_on desc, id desc);
create index purchases_created_by_idx on public.purchases(created_by);

create table public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  purchase_id uuid not null,
  product_id uuid not null,
  product_name text not null,
  sale_unit text not null check (sale_unit in ('unit', 'weight', 'liter')),
  quantity integer not null check (quantity > 0),
  unit_cost numeric(16, 4) not null check (unit_cost >= 0 and unit_cost <> 'NaN'::numeric),
  subtotal numeric(16, 2) not null check (subtotal >= 0 and subtotal <> 'NaN'::numeric),
  unique (business_id, purchase_id, product_id),
  foreign key (business_id, purchase_id) references public.purchases(business_id, id) on delete cascade,
  foreign key (business_id, product_id) references public.products(business_id, id)
);

create index purchase_items_product_idx on public.purchase_items(product_id, business_id);

create table public.payables (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  purchase_id uuid not null,
  due_date date not null,
  total numeric(16, 2) not null check (total > 0 and total <> 'NaN'::numeric),
  balance numeric(16, 2) not null check (balance between 0 and total),
  unique (business_id, id),
  unique (business_id, purchase_id),
  foreign key (business_id, purchase_id) references public.purchases(business_id, id) on delete cascade
);
create index payables_business_due_idx on public.payables(business_id, due_date, id);
create index payables_business_open_due_idx on public.payables(business_id, due_date, id) where balance > 0;

create table public.payable_payments (
  id uuid primary key,
  business_id uuid not null,
  payable_id uuid not null,
  amount numeric(16, 2) not null check (amount > 0 and amount <> 'NaN'::numeric),
  payment_method text not null,
  notes text check (char_length(notes) <= 1000),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  foreign key (business_id, payable_id) references public.payables(business_id, id) on delete cascade
);
create index payable_payments_payable_idx on public.payable_payments(business_id, payable_id, created_at);
create index payable_payments_created_by_idx on public.payable_payments(created_by);

create function private.suppliers_business_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select b.id from public.businesses b join public.profiles p on p.business_id = b.id
  where p.id = auth.uid() and p.role = 'owner' and p.status = 'active'
    and not p.must_change_password and b.status = 'active' and b.enable_suppliers
    and (b.plan_expires_at is null or b.plan_expires_at > now())
    and private.business_session_active();
$$;
revoke all on function private.suppliers_business_id() from public, anon, authenticated, service_role;
grant execute on function private.suppliers_business_id() to authenticated;

do $$
declare v_table text;
begin
  foreach v_table in array array['suppliers','purchases','purchase_items','payables','payable_payments'] loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', v_table);
    execute format('grant select on public.%I to authenticated', v_table);
    execute format('grant select, insert, update, delete on public.%I to service_role', v_table);
    execute format('create policy owner_or_admin_read on public.%I for select to authenticated using
      ((select public.is_super_admin()) or business_id = (select private.suppliers_business_id()))', v_table);
    execute format('create trigger backup_guard_writes before insert or update or delete on public.%I
      for each statement execute function public.backup_guard_writes()', v_table);
  end loop;
end;
$$;

create function private.validate_product_supplier() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if current_user = 'authenticated' then
    if tg_op = 'UPDATE' then
      if old.supplier_id is not distinct from new.supplier_id and old.business_id = new.business_id then
        return new;
      end if;
    end if;
    if new.supplier_id is not null and not exists (
      select 1 from public.suppliers s where s.id = new.supplier_id and s.business_id = new.business_id and s.is_active
    ) then raise exception 'SUPPLIER_UNAVAILABLE'; end if;
    if tg_op = 'UPDATE' and new.business_id is distinct from private.suppliers_business_id() then
      raise exception 'SUPPLIERS_DISABLED';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.validate_product_supplier() from public, anon, authenticated, service_role;
create trigger validate_product_supplier before insert or update of supplier_id, business_id on public.products
for each row execute function private.validate_product_supplier();

-- Acquire the restore guard before locking rows used by supplier transactions.
create function private.lock_supplier_business() returns public.businesses
language plpgsql security invoker set search_path = '' as $$
declare v_business public.businesses;
begin
  if auth.uid() is null then raise exception 'SUPPLIERS_DISABLED'; end if;
  perform 1 from public.backup_operation where id for share;
  if public.is_maintenance_mode() then raise exception 'MAINTENANCE_MODE'; end if;
  select * into v_business from public.businesses
  where id = private.suppliers_business_id() and enable_suppliers and status = 'active' for share;
  if not found then raise exception 'SUPPLIERS_DISABLED'; end if;
  return v_business;
end;
$$;
revoke all on function private.lock_supplier_business() from public, anon, authenticated, service_role;

create function private.save_supplier(p_id uuid, p_values jsonb, p_operation text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_business public.businesses := private.lock_supplier_business();
  v_before public.suppliers;
  v_after public.suppliers;
  v_action text;
begin
  if p_operation <> 'create' then
    select * into v_before from public.suppliers where id = p_id and business_id = v_business.id for update;
    if not found then raise exception 'SUPPLIER_UNAVAILABLE'; end if;
  end if;
  case p_operation
    when 'create' then
      insert into public.suppliers(business_id, name, contact_name, tax_id, phone, email, address, notes)
      values (v_business.id, trim(p_values->>'name'), p_values->>'contact_name', p_values->>'tax_id',
        p_values->>'phone', p_values->>'email', p_values->>'address', p_values->>'notes') returning * into v_after;
      v_action := 'supplier.created';
    when 'update' then
      update public.suppliers set name = trim(p_values->>'name'), contact_name = p_values->>'contact_name',
        tax_id = p_values->>'tax_id', phone = p_values->>'phone', email = p_values->>'email',
        address = p_values->>'address', notes = p_values->>'notes', updated_at = now()
      where id = p_id returning * into v_after;
      v_action := 'supplier.updated';
    when 'status' then
      update public.suppliers set is_active = (p_values->>'is_active')::boolean, updated_at = now()
      where id = p_id returning * into v_after;
      v_action := 'supplier.status_changed';
    when 'delete' then
      delete from public.suppliers where id = p_id;
      v_action := 'supplier.deleted';
    else raise exception 'INVALID_SUPPLIER_OPERATION';
  end case;
  insert into public.audit_logs(business_id, actor_user_id, action, entity_type, entity_id, before_data, after_data)
  values (v_business.id, auth.uid(), v_action, 'supplier', coalesce(v_after.id, v_before.id)::text,
    case when v_before.id is not null then to_jsonb(v_before) end,
    case when v_after.id is not null then to_jsonb(v_after) end);
  return coalesce(v_after.id, v_before.id);
end;
$$;

create function private.confirm_purchase(
  p_id uuid, p_supplier uuid, p_invoice text, p_purchased_on date, p_payment_type text,
  p_due_date date, p_notes text, p_items jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_business public.businesses := private.lock_supplier_business();
  v_product public.products;
  v_item record;
  v_today date := (now() at time zone v_business.timezone)::date;
  v_total numeric(16, 2) := 0;
  v_subtotal numeric(16, 2);
  v_new_stock integer;
begin
  if p_id is null then raise exception 'INVALID_PURCHASE'; end if;
  perform pg_advisory_xact_lock(hashtextextended('monii.purchase.' || p_id::text, 0));
  if exists (select 1 from public.purchases where id = p_id and business_id = v_business.id and created_by = auth.uid()) then
    return p_id;
  end if;
  if p_payment_type is null or p_payment_type not in ('cash', 'credit') or p_purchased_on is null
    or not isfinite(p_purchased_on) or p_purchased_on > v_today
    or (p_payment_type = 'credit' and (p_due_date is null or not isfinite(p_due_date) or p_due_date < p_purchased_on))
    or (p_payment_type = 'cash' and p_due_date is not null)
    or jsonb_typeof(p_items) is distinct from 'array' then raise exception 'INVALID_PURCHASE'; end if;
  if jsonb_array_length(p_items) not between 1 and 100 then raise exception 'INVALID_PURCHASE'; end if;

  perform 1 from public.suppliers where id = p_supplier and business_id = v_business.id and is_active for share;
  if not found then raise exception 'SUPPLIER_UNAVAILABLE'; end if;

  insert into public.purchases(id, business_id, supplier_id, invoice_number, purchased_on, payment_type,
    notes, currency_code, total, created_by)
  values (p_id, v_business.id, p_supplier, trim(p_invoice), p_purchased_on, p_payment_type,
    p_notes, v_business.currency_code, 0, auth.uid());

  -- Match catalog units and take product locks in a consistent order.
  for v_item in select * from jsonb_to_recordset(p_items) as x(
    product_id uuid, quantity integer, sale_unit text, unit_cost numeric, update_cost boolean
  ) order by product_id loop
    select * into v_product from public.products
    where id = v_item.product_id and business_id = v_business.id and is_active for update;
    if not found or v_item.sale_unit is distinct from v_product.sale_unit then
      raise exception 'PURCHASE_PRODUCT_UNAVAILABLE';
    end if;
    if v_item.quantity is null or v_item.quantity <= 0 or v_item.unit_cost is null
      or v_item.unit_cost not between 0 and 999999999999.9999 or scale(v_item.unit_cost) > 4 then
      raise exception 'INVALID_PURCHASE_ITEM';
    end if;

    v_subtotal := round(v_item.unit_cost * v_item.quantity /
      case when v_product.sale_unit = 'unit' then 1 else 1000 end, 2);
    v_total := v_total + v_subtotal;
    insert into public.purchase_items(business_id, purchase_id, product_id, product_name, sale_unit, quantity, unit_cost, subtotal)
    values (v_business.id, p_id, v_product.id, v_product.name, v_product.sale_unit, v_item.quantity, v_item.unit_cost, v_subtotal);

    if v_business.use_stock then
      v_new_stock := v_product.stock_quantity + v_item.quantity;
      update public.products set stock_quantity = v_new_stock where id = v_product.id;
      insert into public.inventory_adjustments(business_id, product_id, previous_quantity, new_quantity, difference, reason, created_by)
      values (v_business.id, v_product.id, v_product.stock_quantity, v_new_stock, v_item.quantity,
        'Compra · Factura ' || trim(p_invoice), auth.uid());
    end if;
    if v_item.update_cost and v_item.unit_cost <> v_product.cost_price then
      update public.products set cost_price = v_item.unit_cost where id = v_product.id;
    end if;
  end loop;
  update public.purchases set total = v_total where id = p_id;
  if p_payment_type = 'credit' then
    if v_total <= 0 then raise exception 'PURCHASE_CREDIT_REQUIRES_TOTAL'; end if;
    insert into public.payables(business_id, purchase_id, due_date, total, balance)
    values (v_business.id, p_id, p_due_date, v_total, v_total);
  end if;
  insert into public.audit_logs(business_id, actor_user_id, action, entity_type, entity_id, after_data)
  values (v_business.id, auth.uid(), 'purchase.confirmed', 'purchase', p_id::text,
    jsonb_build_object('supplier_id', p_supplier, 'invoice_number', trim(p_invoice), 'total', v_total, 'currency_code', v_business.currency_code));
  return p_id;
end;
$$;

create function private.record_payable_payment(
  p_id uuid, p_payable uuid, p_amount numeric, p_method uuid, p_notes text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_business public.businesses := private.lock_supplier_business();
  v_payable public.payables;
  v_method text;
begin
  if p_id is null then raise exception 'INVALID_PAYABLE_PAYMENT'; end if;
  perform pg_advisory_xact_lock(hashtextextended('monii.payable_payment.' || p_id::text, 0));
  if exists (
    select 1 from public.payable_payments
    where id = p_id and business_id = v_business.id and payable_id = p_payable and created_by = auth.uid()
  ) then return p_id; end if;

  select * into v_payable from public.payables where id = p_payable and business_id = v_business.id for update;
  if not found then raise exception 'PAYABLE_UNAVAILABLE'; end if;
  if p_amount is null or p_amount not between 0.01 and v_payable.balance or scale(p_amount) > 2 then
    raise exception 'INVALID_PAYABLE_PAYMENT';
  end if;
  select name into v_method from public.payment_methods where id = p_method and business_id = v_business.id and is_active;
  if not found then raise exception 'SUPPLIER_PAYMENT_METHOD_UNAVAILABLE'; end if;

  insert into public.payable_payments(id, business_id, payable_id, amount, payment_method, notes, created_by)
  values (p_id, v_business.id, p_payable, p_amount, v_method, p_notes, auth.uid());
  update public.payables set balance = v_payable.balance - p_amount where id = p_payable;
  insert into public.audit_logs(business_id, actor_user_id, action, entity_type, entity_id, after_data)
  values (v_business.id, auth.uid(), 'payable.payment_recorded', 'payable', p_payable::text,
    jsonb_build_object('payment_id', p_id, 'amount', p_amount, 'balance', v_payable.balance - p_amount));
  return p_id;
end;
$$;

-- Public invoker wrappers keep the privileged implementations outside the Data API.
create function public.save_supplier(p_id uuid, p_values jsonb, p_operation text) returns uuid
language sql security invoker set search_path = '' as $$
  select private.save_supplier(p_id, p_values, p_operation);
$$;
create function public.confirm_purchase(
  p_id uuid, p_supplier uuid, p_invoice text, p_purchased_on date, p_payment_type text,
  p_due_date date, p_notes text, p_items jsonb
) returns uuid language sql security invoker set search_path = '' as $$
  select private.confirm_purchase(p_id, p_supplier, p_invoice, p_purchased_on, p_payment_type, p_due_date, p_notes, p_items);
$$;
create function public.record_payable_payment(p_id uuid, p_payable uuid, p_amount numeric, p_method uuid, p_notes text) returns uuid
language sql security invoker set search_path = '' as $$
  select private.record_payable_payment(p_id, p_payable, p_amount, p_method, p_notes);
$$;
do $$
declare v_schema text; v_signature text;
begin
  foreach v_schema in array array['private', 'public'] loop
    foreach v_signature in array array['save_supplier(uuid,jsonb,text)',
      'confirm_purchase(uuid,uuid,text,date,text,date,text,jsonb)',
      'record_payable_payment(uuid,uuid,numeric,uuid,text)'] loop
      execute format('revoke all on function %I.%s from public, anon, authenticated, service_role', v_schema, v_signature);
      execute format('grant execute on function %I.%s to authenticated', v_schema, v_signature);
    end loop;
  end loop;
end;
$$;

-- Earlier fingerprints must continue to describe the schema before this module.
create function private.backup_schema_with_suppliers(
  p_skip_rounding boolean, p_skip_presentations boolean, p_skip_suppliers boolean
) returns text language sql stable security invoker set search_path = '' as $$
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
    and c.table_name = any(array['businesses','profiles','categories','payment_methods','customers','products',
      'product_presentations','business_currencies','sales','sale_items','sale_payments','sale_exchange_rates',
      'receivables','receivable_payments','inventory_adjustments','audit_logs','exchange_rates','platform_settings',
      'suppliers','purchases','purchase_items','payables','payable_payments']);
$$;
revoke all on function private.backup_schema_with_suppliers(boolean, boolean, boolean) from public, anon, authenticated, service_role;
grant execute on function private.backup_schema_with_suppliers(boolean, boolean, boolean) to service_role;

create or replace function private.backup_schema_with_presentations(p_skip_rounding boolean, p_skip_presentations boolean) returns text
language sql stable security invoker set search_path = '' as $$
  select private.backup_schema_with_suppliers(p_skip_rounding, p_skip_presentations, true);
$$;
create or replace function public.backup_schema_fingerprint(p_exclude_rounding_strategy boolean) returns text
language sql stable security invoker set search_path = '' as $$
  select private.backup_schema_with_suppliers(p_exclude_rounding_strategy, false, false);
$$;
create or replace function public.backup_team_schema_versions() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'current', public.backup_schema_fingerprint(),
    'supplierPrevious', private.backup_schema_with_presentations(false, false),
    'presentationPrevious', private.backup_schema_with_presentations(false, true),
    'roundingPrevious', case when current_fingerprint = private.backup_schema_with_presentations(true, true) then current_fingerprint end,
    'previous', case when current_fingerprint = private.backup_schema_with_presentations(true, true) then previous_fingerprint end,
    'pricingLegacy', case when current_fingerprint = private.backup_schema_with_presentations(true, true) then pricing_legacy_fingerprint end
  ) from private.team_backup_schema where id;
$$;

do $$
declare v_original text; v_updated text; v_next text;
begin
  v_original := pg_get_functiondef('public.export_business_backup(uuid,uuid)'::regprocedure);
  v_updated := replace(v_original, $old$'businesses','profiles','categories','payment_methods','customers','products','product_presentations',$old$,
    $new$'businesses','profiles','categories','payment_methods','customers','products','product_presentations','suppliers','purchases','purchase_items','payables','payable_payments',$new$);
  if v_updated = v_original then raise exception 'BACKUP_EXPORT_SHAPE_CHANGED'; end if;
  execute v_updated;

  v_original := pg_get_functiondef('public.restore_business_backup(uuid,uuid,uuid,uuid,jsonb)'::regprocedure);
  v_updated := replace(v_original, $old$'businesses','profiles','categories','payment_methods','customers','products','product_presentations',$old$,
    $new$'businesses','profiles','categories','payment_methods','customers','products','product_presentations','suppliers','purchases','purchase_items','payables','payable_payments',$new$);
  if v_updated = v_original then raise exception 'BACKUP_VALIDATION_SHAPE_CHANGED'; end if;
  v_next := replace(v_updated, $old$'sales','receivables','receivable_payments','inventory_adjustments'] loop$old$,
    $new$'sales','receivables','receivable_payments','inventory_adjustments','suppliers','purchases','purchase_items','payables','payable_payments'] loop$new$);
  if v_next = v_updated then raise exception 'BACKUP_TENANT_CHECK_CHANGED'; end if;
  v_updated := replace(v_next, $old$'sale_items','sales','product_presentations','products','categories'$old$,
    $new$'sale_items','sales','product_presentations','payable_payments','payables','purchase_items','purchases','products','suppliers','categories'$new$);
  if v_updated = v_next then raise exception 'BACKUP_DELETE_ORDER_CHANGED'; end if;
  v_next := replace(v_updated, $old$'categories','payment_methods','customers','products','product_presentations','business_currencies',$old$,
    $new$'categories','payment_methods','customers','suppliers','products','product_presentations','purchases','purchase_items','payables','payable_payments','business_currencies',$new$);
  if v_next = v_updated then raise exception 'BACKUP_INSERT_ORDER_CHANGED'; end if;
  v_updated := replace(v_next, $old$  -- Never permit IDs$old$, $new$  if exists (
    select 1 from (
      select business_id, created_by from jsonb_populate_recordset(null::public.purchases, v_data->'purchases')
      union all
      select business_id, created_by from jsonb_populate_recordset(null::public.payable_payments, v_data->'payable_payments')
    ) record
    left join public.profiles p on p.id = record.created_by
    where p.id is null or p.role <> 'owner' or p.business_id is distinct from record.business_id
  ) then raise exception 'INVALID_BACKUP_RELATIONS'; end if;
  if exists (
    with items as (
      select business_id, purchase_id, sum(subtotal) as total
      from jsonb_populate_recordset(null::public.purchase_items, v_data->'purchase_items')
      group by business_id, purchase_id
    ), payments as (
      select business_id, payable_id, sum(amount) as total
      from jsonb_populate_recordset(null::public.payable_payments, v_data->'payable_payments')
      group by business_id, payable_id
    )
    select 1 from jsonb_populate_recordset(null::public.purchases, v_data->'purchases') p
    left join items i on i.business_id = p.business_id and i.purchase_id = p.id
    left join jsonb_populate_recordset(null::public.payables, v_data->'payables') a
      on a.business_id = p.business_id and a.purchase_id = p.id
    left join payments r on r.business_id = a.business_id and r.payable_id = a.id
    where p.total is distinct from i.total
      or (p.payment_type = 'cash' and a.id is not null)
      or (p.payment_type = 'credit' and (a.id is null or a.total <> p.total
        or a.due_date < p.purchased_on or a.balance <> a.total - coalesce(r.total, 0)))
  ) then raise exception 'INVALID_BACKUP_RELATIONS'; end if;
  -- Never permit IDs$new$);
  if v_updated = v_next then raise exception 'BACKUP_ACTOR_CHECK_CHANGED'; end if;
  execute v_updated;
end;
$$;

notify pgrst, 'reload schema';
commit;
