begin;
create table private.team_backup_schema (
  id boolean primary key default true check(id),
  previous_fingerprint text not null,
  pricing_legacy_fingerprint text,
  current_fingerprint text
);
insert into private.team_backup_schema(id,previous_fingerprint,pricing_legacy_fingerprint)
select true,public.backup_schema_fingerprint(),legacy_fingerprint from private.pricing_backup_schema where id;
revoke all on private.team_backup_schema from public,anon,authenticated;
grant select on private.team_backup_schema to service_role;

alter table public.profiles drop constraint profile_business_by_role;
alter table public.profiles add constraint profile_business_by_role check (
  (role='super_admin' and business_id is null) or (role in ('owner','seller') and business_id is not null)
);
alter table public.profiles add column can_discount boolean not null default false,
  add column can_credit boolean not null default false;
create index profiles_business_role_idx on public.profiles(business_id,role);
create index sales_business_created_by_sold_idx on public.sales(business_id,created_by,sold_at desc);

create function private.business_session_active() returns boolean
language sql stable security definer set search_path='' as $$
  select case when nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id' is null then true
    else exists(select 1 from auth.sessions where id=(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id')::uuid and user_id=auth.uid()) end;
$$;
revoke all on function private.business_session_active() from public,anon,authenticated,service_role;
grant execute on function private.business_session_active() to authenticated;
create function public.business_session_active() returns boolean language sql stable security invoker set search_path='' as $$ select private.business_session_active(); $$;
revoke all on function public.business_session_active() from public,anon,authenticated,service_role;
grant execute on function public.business_session_active() to authenticated;

-- Existing tenant policies remain owner-only. Sellers cannot read costs via
-- products/sales/sale_items or mutate the catalog through the Data API.
create or replace function public.current_business_id() returns uuid
language sql stable security definer set search_path='' as $$
  select p.business_id from public.profiles p join public.businesses b on b.id=p.business_id
  where p.id=auth.uid() and p.role='owner' and p.status='active' and b.status='active';
$$;
create function private.seller_business_id() returns uuid
language sql stable security definer set search_path='' as $$
  select p.business_id from public.profiles p join public.businesses b on b.id=p.business_id
  where p.id=auth.uid() and p.role='seller' and p.status='active' and b.status='active' and private.business_session_active();
$$;
revoke all on function private.seller_business_id() from public,anon,authenticated,service_role;
grant execute on function private.seller_business_id() to authenticated;
-- Do not expose the entire business row (including global pricing settings).
create function private.seller_business_context() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('name',b.name,'status',b.status,'plan_tier',b.plan_tier,'plan_expires_at',b.plan_expires_at,
    'currency_code',b.currency_code,'timezone',b.timezone,'accent_theme',b.accent_theme,
    'logo_path',b.logo_path,'contact_email',b.contact_email,'contact_phone',b.contact_phone,'address',b.address)
  from public.businesses b where b.id=private.seller_business_id();
$$;
revoke all on function private.seller_business_context() from public,anon,authenticated,service_role;
grant execute on function private.seller_business_context() to authenticated;
create function public.seller_business_context() returns jsonb language sql stable security invoker set search_path='' as $$ select private.seller_business_context(); $$;
revoke all on function public.seller_business_context() from public,anon,authenticated,service_role;
grant execute on function public.seller_business_context() to authenticated;
create policy profiles_owner_team_select on public.profiles for select to authenticated
using(business_id=(select public.current_business_id()) and role in ('owner','seller'));
create policy business_assets_seller_select on storage.objects for select to authenticated
using(bucket_id='business-assets' and (storage.foldername(name))[1]=(select private.seller_business_id())::text);

create function private.require_sale_access(p_discount numeric default 0,p_credit boolean default false)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_profile public.profiles; v_business public.businesses;
begin
  select * into v_profile from public.profiles where id=auth.uid() and status='active' and role in ('owner','seller') for share;
  select * into v_business from public.businesses where id=v_profile.business_id and status='active' for share;
  if v_profile.id is null or v_business.id is null or v_profile.must_change_password or not private.business_session_active()
    or (v_business.plan_expires_at is not null and v_business.plan_expires_at<=now()) then raise exception 'UNAUTHORIZED'; end if;
  if public.is_maintenance_mode() then raise exception 'MAINTENANCE_MODE'; end if;
  if v_profile.role='seller' then
    if coalesce(p_discount,0)>0 and not v_profile.can_discount then raise exception 'SELLER_DISCOUNTS_DISABLED'; end if;
    if p_credit and not v_profile.can_credit then raise exception 'SELLER_CREDITS_DISABLED'; end if;
  end if;
  return v_business.id;
end; $$;
revoke all on function private.require_sale_access(numeric,boolean) from public,anon,authenticated,service_role;

-- Reuse the tested transactional sale engines, including stock locks, mixed
-- payments, weight calculations and historical exchange rates. Guard every
-- legacy entry point so a seller cannot bypass permissions with an older RPC.
do $$ declare r record; v_definition text; v_new text;
begin
  for r in select p.oid,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in ('confirm_sale','confirm_sale_v2','confirm_sale_v3','confirm_credit_sale') loop
    v_definition:=pg_get_functiondef(r.oid);
    v_new:=replace(replace(v_definition,'p.role = ''owner''','p.role in (''owner'',''seller'')'),'role = ''owner''','role in (''owner'',''seller'')');
    if v_new=v_definition then raise exception 'SALE_ENGINE_SHAPE_CHANGED:%',r.proname; end if;
    v_new:=regexp_replace(v_new,E'\\mbegin\\M', 'begin' || chr(10) ||
      format('  perform private.require_sale_access(p_discount,%L::boolean);',r.proname='confirm_credit_sale'),'i');
    execute v_new;
  end loop;
end $$;

create function private.seller_pos_data() returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_profile public.profiles; v_business public.businesses;
begin
  v_id:=private.require_sale_access();
  select * into v_profile from public.profiles where id=auth.uid();
  select * into v_business from public.businesses where id=v_id;
  if v_profile.role<>'seller' then raise exception 'UNAUTHORIZED'; end if;
  return jsonb_build_object(
    'products',coalesce((select jsonb_agg(jsonb_build_object(
      'id',p.id,'name',p.name,'sku',p.sku,'description',p.description,'image_path',p.image_path,
      'sale_price',p.sale_price,'sale_unit',p.sale_unit,'stock_quantity',p.stock_quantity,
      'low_stock_threshold',p.low_stock_threshold,'is_active',p.is_active,'category_id',p.category_id,
      'categories',case when c.id is null then null else jsonb_build_object('name',c.name) end,'created_at',p.created_at
    ) order by p.created_at desc) from public.products p left join public.categories c on c.id=p.category_id
      where p.business_id=v_id and p.is_active),'[]'::jsonb),
    'methods',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'is_active',is_active,'display_order',display_order) order by display_order,name)
      from public.payment_methods where business_id=v_id and is_active),'[]'::jsonb),
    'features',jsonb_build_object('use_stock',v_business.use_stock,'allow_discounts',v_business.allow_discounts and v_profile.can_discount,
      'allow_sale_notes',v_business.allow_sale_notes,'enable_customers',v_business.enable_customers,
      'enable_credits',v_business.enable_credits and v_profile.can_credit,'enable_stock_adjustments',false,
      'enable_multicurrency',v_business.enable_multicurrency,'enable_barcode_scanner',v_business.enable_barcode_scanner),
    'customers',case when v_business.enable_customers then coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'phone',c.phone,'is_active',c.is_active,
      'overdue_count',case when v_profile.can_credit then (select count(*) from public.receivables r where r.customer_id=c.id and r.business_id=v_id and r.status='open' and r.due_date<current_date) else 0 end,
      'overdue_balance',case when v_profile.can_credit then (select coalesce(sum(r.balance),0) from public.receivables r where r.customer_id=c.id and r.business_id=v_id and r.status='open' and r.due_date<current_date) else 0 end))
      from public.customers c where c.business_id=v_id and c.is_active),'[]'::jsonb) else '[]'::jsonb end,
    'currency',v_business.currency_code,'multicurrency',v_business.enable_multicurrency,
    'settings',coalesce((select jsonb_agg(to_jsonb(c)-'business_id' order by display_order) from public.business_currencies c where business_id=v_id),'[]'::jsonb),
    'rates',coalesce((select jsonb_agg(to_jsonb(r)) from public.exchange_rates r where base_currency=v_business.currency_code),'[]'::jsonb)
  );
end; $$;
revoke all on function private.seller_pos_data() from public,anon,authenticated,service_role;
grant execute on function private.seller_pos_data() to authenticated;
create function public.seller_pos_data() returns jsonb language sql security invoker set search_path='' as $$ select private.seller_pos_data(); $$;
revoke all on function public.seller_pos_data() from public,anon,authenticated,service_role;
grant execute on function public.seller_pos_data() to authenticated;

create function private.seller_sales(p_from timestamptz default null,p_until timestamptz default null,p_sale_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
  v_id:=private.require_sale_access();
  if not exists(select 1 from public.profiles where id=auth.uid() and role='seller') then raise exception 'UNAUTHORIZED'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id',s.id,'sale_number',s.sale_number,'sold_at',s.sold_at,'subtotal',s.subtotal,'total',s.total,'discount',s.discount,
    'created_by',s.created_by,'seller_name',p.full_name,'payment_method_name',s.payment_method_name,'status',s.status,
    'note',s.note,'customer_name',s.customer_name,'customers',case when c.id is null then null else jsonb_build_object('phone',c.phone) end,
    'void_reason',s.void_reason,'voided_at',s.voided_at,
    'sale_items',case when p_sale_id is null then null else (select jsonb_agg(jsonb_build_object('id',i.id,'product_name',i.product_name,
      'product_sku',i.product_sku,'quantity',i.quantity,'sale_unit',i.sale_unit,'unit_price',i.unit_price,'subtotal',i.subtotal)) from public.sale_items i where sale_id=s.id) end,
    'sale_payments',case when p_sale_id is null then null else (select jsonb_agg(jsonb_build_object('id',id,'payment_method_name',payment_method_name,'amount',amount)) from public.sale_payments where sale_id=s.id) end,
    'sale_exchange_rates',case when p_sale_id is null then null else (select jsonb_agg(to_jsonb(r)-'sale_id') from public.sale_exchange_rates r where sale_id=s.id) end
  ) order by s.sold_at desc) from public.sales s join public.profiles p on p.id=s.created_by left join public.customers c on c.id=s.customer_id
    where s.business_id=v_id and s.created_by=auth.uid() and (p_sale_id is null or s.id=p_sale_id)
      and (p_from is null or s.sold_at>=p_from) and (p_until is null or s.sold_at<p_until)),'[]'::jsonb);
end; $$;
revoke all on function private.seller_sales(timestamptz,timestamptz,uuid) from public,anon,authenticated,service_role;
grant execute on function private.seller_sales(timestamptz,timestamptz,uuid) to authenticated;
create function public.seller_sales(p_from timestamptz default null,p_until timestamptz default null,p_sale_id uuid default null)
returns jsonb language sql security invoker set search_path='' as $$ select private.seller_sales(p_from,p_until,p_sale_id); $$;
revoke all on function public.seller_sales(timestamptz,timestamptz,uuid) from public,anon,authenticated,service_role;
grant execute on function public.seller_sales(timestamptz,timestamptz,uuid) to authenticated;

create function private.update_team_member(p_id uuid,p_name text,p_active boolean,p_discount boolean,p_credit boolean)
returns void language plpgsql security definer set search_path='' as $$
declare v_business uuid; v_before public.profiles;
begin
  v_business:=private.require_sale_access();
  if not exists(select 1 from public.profiles where id=auth.uid() and role='owner') then raise exception 'UNAUTHORIZED'; end if;
  if p_name is null or char_length(trim(p_name)) not between 2 and 100 or p_active is null or p_discount is null or p_credit is null then raise exception 'INVALID_MEMBER'; end if;
  select * into v_before from public.profiles where id=p_id and business_id=v_business and role='seller' for update;
  if v_before.id is null then raise exception 'MEMBER_NOT_FOUND'; end if;
  update public.profiles set full_name=trim(p_name),status=case when p_active then 'active'::public.record_status else 'inactive'::public.record_status end,
    can_discount=p_discount,can_credit=p_credit where id=p_id;
  if not p_active then delete from auth.sessions where user_id=p_id; end if;
  insert into public.audit_logs(business_id,actor_user_id,action,entity_type,entity_id,before_data,after_data)
  values(v_business,auth.uid(),'team.member_updated','profile',p_id::text,
    jsonb_build_object('status',v_before.status,'can_discount',v_before.can_discount,'can_credit',v_before.can_credit),
    jsonb_build_object('active',p_active,'can_discount',p_discount,'can_credit',p_credit));
end; $$;
revoke all on function private.update_team_member(uuid,text,boolean,boolean,boolean) from public,anon,authenticated,service_role;
grant execute on function private.update_team_member(uuid,text,boolean,boolean,boolean) to authenticated;
create function public.update_team_member(p_id uuid,p_name text,p_active boolean,p_discount boolean,p_credit boolean)
returns void language sql security invoker set search_path='' as $$ select private.update_team_member(p_id,p_name,p_active,p_discount,p_credit); $$;
revoke all on function public.update_team_member(uuid,text,boolean,boolean,boolean) from public,anon,authenticated,service_role;
grant execute on function public.update_team_member(uuid,text,boolean,boolean,boolean) to authenticated;

create function public.register_team_member(p_actor uuid,p_id uuid,p_name text,p_discount boolean,p_credit boolean)
returns void language plpgsql security invoker set search_path='' as $$
declare v_business uuid;
begin
  select p.business_id into v_business from public.profiles p join public.businesses b on b.id=p.business_id
    where p.id=p_actor and p.role='owner' and p.status='active' and not p.must_change_password
      and b.status='active' and (b.plan_expires_at is null or b.plan_expires_at>now()) for share of p,b;
  if v_business is null or public.is_maintenance_mode() then raise exception 'UNAUTHORIZED'; end if;
  if p_name is null or char_length(trim(p_name)) not between 2 and 100 then raise exception 'INVALID_MEMBER'; end if;
  insert into public.profiles(id,business_id,full_name,role,can_discount,can_credit,must_change_password)
    values(p_id,v_business,trim(p_name),'seller',p_discount,p_credit,true);
  insert into public.audit_logs(business_id,actor_user_id,action,entity_type,entity_id)
    values(v_business,p_actor,'team.member_created','profile',p_id::text);
end; $$;
revoke all on function public.register_team_member(uuid,uuid,text,boolean,boolean) from public,anon,authenticated;
grant execute on function public.register_team_member(uuid,uuid,text,boolean,boolean) to service_role;
grant execute on function public.is_maintenance_mode() to service_role;

-- Backups contain the seller profiles but never restore Auth credentials or
-- reactivate sellers/change their current permissions. Missing sellers are
-- deactivated; their profile identity is retained for historical references.
do $$ declare v_definition text; v_new text;
begin
  v_definition:=pg_get_functiondef('public.restore_business_backup(uuid,uuid,uuid,uuid,jsonb)'::regprocedure);
  v_new:=replace(v_definition,'p.role = ''owner'' and','p.role in (''owner'',''seller'') and');
  v_new:=replace(v_new,'  if v_lock.business_id is null then' || chr(13) || chr(10) || '    update public.businesses',
    '  update public.profiles set status=''inactive'' where role=''seller'' and (v_lock.business_id is null or business_id=v_lock.business_id) and id not in (select id from jsonb_populate_recordset(null::public.profiles,v_data->''profiles''));' || chr(10) || '  if v_lock.business_id is null then' || chr(10) || '    update public.businesses');
  -- LF and CRLF source files are both supported.
  if position('where role=''seller''' in v_new)=0 then
    v_new:=replace(v_new,'  if v_lock.business_id is null then' || chr(10) || '    update public.businesses',
    '  update public.profiles set status=''inactive'' where role=''seller'' and (v_lock.business_id is null or business_id=v_lock.business_id) and id not in (select id from jsonb_populate_recordset(null::public.profiles,v_data->''profiles''));' || chr(10) || '  if v_lock.business_id is null then' || chr(10) || '    update public.businesses');
  end if;
  if position('where role=''seller''' in v_new)=0 or v_new=v_definition then raise exception 'BACKUP_ENGINE_SHAPE_CHANGED'; end if;
  execute v_new;
end $$;
-- Permissions are current security state, deliberately not restored. Excluding
-- just these two fields keeps existing backup archives and the previously
-- deployed app compatible during rollout; all transactional columns still
-- participate in the fingerprint.
create or replace function public.backup_schema_fingerprint() returns text
language sql stable security invoker set search_path='' as $$
  select md5(string_agg(c.table_name || '.' || c.column_name || ':' || c.udt_name,
    ',' order by c.table_name,c.ordinal_position))
  from information_schema.columns c where c.table_schema='public'
    and c.table_name=any(array['businesses','profiles','categories','payment_methods','customers','products',
      'business_currencies','sales','sale_items','sale_payments','sale_exchange_rates','receivables',
      'receivable_payments','inventory_adjustments','audit_logs','exchange_rates','platform_settings'])
    and not (c.table_name='profiles' and c.column_name in ('can_discount','can_credit'));
$$;
update private.team_backup_schema set current_fingerprint=public.backup_schema_fingerprint() where id;
create function public.backup_team_schema_versions() returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('current',public.backup_schema_fingerprint(),
    'previous',case when current_fingerprint=public.backup_schema_fingerprint() then previous_fingerprint else null end,
    'pricingLegacy',case when current_fingerprint=public.backup_schema_fingerprint() then pricing_legacy_fingerprint else null end)
  from private.team_backup_schema where id;
$$;
revoke all on function public.backup_team_schema_versions() from public,anon,authenticated;
grant execute on function public.backup_team_schema_versions() to service_role;
notify pgrst,'reload schema';
commit;
