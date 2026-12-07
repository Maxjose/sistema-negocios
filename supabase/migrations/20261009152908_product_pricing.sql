begin;

-- Preserve the exact pre-pricing schema for a narrowly scoped backup upgrade.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;
create table private.pricing_backup_schema (
  id boolean primary key default true check (id),
  legacy_fingerprint text not null,
  current_fingerprint text
);
alter table private.pricing_backup_schema enable row level security;
revoke all on private.pricing_backup_schema from public, anon, authenticated;
grant select on private.pricing_backup_schema to service_role;
insert into private.pricing_backup_schema(id, legacy_fingerprint)
values (true, public.backup_schema_fingerprint());

alter table public.businesses add column global_markup_percent numeric(7,2)
  check (global_markup_percent between 0 and 10000);
alter table public.products
  add column pricing_mode text not null default 'fixed'
    check (pricing_mode in ('fixed', 'individual', 'global')),
  add column markup_percent numeric(7,2),
  add constraint products_markup_valid check (
    (pricing_mode = 'individual' and markup_percent is not null and markup_percent between 0 and 10000)
    or (pricing_mode in ('fixed', 'global') and markup_percent is null)
  );
create index products_global_pricing_idx on public.products(business_id, id)
where pricing_mode = 'global';

-- RLS still controls the triggering product write. The private trigger only
-- reads its parent business under a shared lock and calculates NEW.sale_price.
-- The lock serializes inserts/edits with a global-rate update; conflicting row
-- edits can abort with a deadlock, but cannot commit a stale calculated price.
create function private.calculate_product_price() returns trigger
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
    new.sale_price := round(new.cost_price * (1 + v_percent / 100), 2);
  end if;
  return new;
end; $$;
revoke all on function private.calculate_product_price() from public, anon, authenticated, service_role;
create trigger products_calculate_price before insert or update of cost_price, sale_price, pricing_mode, markup_percent, business_id
on public.products for each row execute function private.calculate_product_price();

-- Runs for every global percentage change, including administrative writes.
-- Reprices only linked products in this business, including inactive products.
create function private.reprice_business_products() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare v_count integer;
begin
  if new.global_markup_percent is not distinct from old.global_markup_percent then return new; end if;
  update public.products set sale_price = sale_price
  where business_id = new.id and pricing_mode = 'global';
  get diagnostics v_count = row_count;
  if auth.uid() is not null and coalesce(current_setting('monii.restore_token', true), '') = '' then
    insert into public.audit_logs(business_id, actor_user_id, action, entity_type, entity_id, before_data, after_data)
    values(new.id, auth.uid(), 'business.pricing_updated', 'business', new.id::text,
      jsonb_build_object('global_markup_percent', old.global_markup_percent),
      jsonb_build_object('global_markup_percent', new.global_markup_percent, 'updated_products', v_count));
  end if;
  return new;
end; $$;
revoke all on function private.reprice_business_products() from public, anon, authenticated, service_role;
create trigger businesses_reprice_products after update of global_markup_percent
on public.businesses for each row execute function private.reprice_business_products();

-- Owners cannot update businesses directly. This private privileged operation
-- authorizes the owner and changes only the percentage of their own business.
create function private.set_global_markup(p_percent numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare v_business_id uuid;
begin
  if p_percent is null or p_percent < 0 or p_percent > 10000 or p_percent <> round(p_percent, 2) then
    raise exception 'INVALID_MARKUP';
  end if;
  select p.business_id into v_business_id from public.profiles p
  join public.businesses b on b.id = p.business_id
  where p.id = auth.uid() and p.role = 'owner' and p.status = 'active'
    and not p.must_change_password and b.status = 'active'
    and (b.plan_expires_at is null or b.plan_expires_at > now());
  if v_business_id is null then raise exception 'UNAUTHORIZED'; end if;
  if public.is_maintenance_mode() then raise exception 'MAINTENANCE_MODE'; end if;
  update public.businesses set global_markup_percent = p_percent where id = v_business_id;
end; $$;
revoke all on function private.set_global_markup(numeric) from public, anon, authenticated, service_role;
grant execute on function private.set_global_markup(numeric) to authenticated;
create function public.set_global_markup(p_percent numeric) returns void
language sql security invoker set search_path = '' as $$
  select private.set_global_markup(p_percent);
$$;
revoke all on function public.set_global_markup(numeric) from public, anon, authenticated, service_role;
grant execute on function public.set_global_markup(numeric) to authenticated;

update private.pricing_backup_schema set current_fingerprint = public.backup_schema_fingerprint() where id;
create function public.backup_pricing_schema_versions() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('current', public.backup_schema_fingerprint(),
    'legacy', case when current_fingerprint = public.backup_schema_fingerprint() then legacy_fingerprint else null end)
  from private.pricing_backup_schema where id;
$$;
revoke all on function public.backup_pricing_schema_versions() from public, anon, authenticated;
grant execute on function public.backup_pricing_schema_versions() to service_role;
notify pgrst, 'reload schema';
commit;
