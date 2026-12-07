begin;

create schema if not exists private;

-- The delete policy authorizes the operation. Only the trigger can write this
-- audit record, and both writes roll back together if a foreign key blocks it.
create function private.audit_product_deletion()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is not null then
    insert into public.audit_logs (
      business_id, actor_user_id, action, entity_type, entity_id, before_data
    ) values (
      old.business_id, v_actor, 'product.deleted', 'product', old.id::text, to_jsonb(old)
    );
  end if;
  return old;
end;
$$;

revoke all on function private.audit_product_deletion() from public, anon, authenticated;

create trigger audit_product_deletion
after delete on public.products
for each row execute function private.audit_product_deletion();

commit;
