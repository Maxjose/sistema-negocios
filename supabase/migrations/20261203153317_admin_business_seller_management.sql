begin;

-- Both callers authorize the business before invoking this internal mutation.
create function private.save_business_seller(
  p_business_id uuid, p_id uuid, p_name text,
  p_active boolean, p_discount boolean, p_credit boolean
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_before public.profiles;
  v_status public.record_status;
begin
  if p_name is null or char_length(trim(p_name)) not between 2 and 100
    or p_active is null or p_discount is null or p_credit is null then
    raise exception 'INVALID_MEMBER';
  end if;

  select * into v_before from public.profiles
  where id = p_id and business_id = p_business_id and role = 'seller'
  for update;
  if not found then raise exception 'MEMBER_NOT_FOUND'; end if;

  v_status := case when p_active then 'active'::public.record_status else 'inactive'::public.record_status end;
  update public.profiles
  set full_name = trim(p_name), status = v_status, can_discount = p_discount, can_credit = p_credit
  where id = p_id;

  if not p_active then delete from auth.sessions where user_id = p_id; end if;

  insert into public.audit_logs(business_id, actor_user_id, action, entity_type, entity_id, before_data, after_data)
  values (p_business_id, auth.uid(), 'team.member_updated', 'profile', p_id::text,
    jsonb_build_object('full_name', v_before.full_name, 'status', v_before.status,
      'can_discount', v_before.can_discount, 'can_credit', v_before.can_credit),
    jsonb_build_object('full_name', trim(p_name), 'status', v_status,
      'can_discount', p_discount, 'can_credit', p_credit));
end;
$$;
revoke all on function private.save_business_seller(uuid, uuid, text, boolean, boolean, boolean)
  from public, anon, authenticated, service_role;

create or replace function private.update_team_member(
  p_id uuid, p_name text, p_active boolean, p_discount boolean, p_credit boolean
) returns void language plpgsql security definer set search_path = '' as $$
declare v_business uuid;
begin
  v_business := private.require_sale_access();
  if not exists(select 1 from public.profiles where id = auth.uid() and role = 'owner') then
    raise exception 'UNAUTHORIZED';
  end if;
  perform private.save_business_seller(v_business, p_id, p_name, p_active, p_discount, p_credit);
end;
$$;

create function private.admin_update_business_seller(
  p_business_id uuid, p_id uuid, p_name text,
  p_active boolean, p_discount boolean, p_credit boolean
) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.profiles
  where id = auth.uid() and role = 'super_admin' and status = 'active' and not must_change_password
  for share;
  if not found then raise exception 'UNAUTHORIZED'; end if;
  if public.is_maintenance_mode() then raise exception 'MAINTENANCE_MODE'; end if;

  perform private.save_business_seller(p_business_id, p_id, p_name, p_active, p_discount, p_credit);
end;
$$;
revoke all on function private.admin_update_business_seller(uuid, uuid, text, boolean, boolean, boolean)
  from public, anon, authenticated, service_role;
grant execute on function private.admin_update_business_seller(uuid, uuid, text, boolean, boolean, boolean)
  to authenticated;

create function public.admin_update_business_seller(
  p_business_id uuid, p_id uuid, p_name text,
  p_active boolean, p_discount boolean, p_credit boolean
) returns void language sql security invoker set search_path = '' as $$
  select private.admin_update_business_seller(p_business_id, p_id, p_name, p_active, p_discount, p_credit);
$$;
revoke all on function public.admin_update_business_seller(uuid, uuid, text, boolean, boolean, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_update_business_seller(uuid, uuid, text, boolean, boolean, boolean)
  to authenticated;

notify pgrst, 'reload schema';
commit;
