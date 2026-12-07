begin;

-- Platform communications are independent of transactional business backups.
create table public.business_notices (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 160),
  message text not null check (length(btrim(message)) between 1 and 5000),
  priority text not null check (priority in ('info','important','urgent')),
  audience text not null check (audience in ('all','selected')),
  status text not null default 'draft' check (status in ('draft','published','withdrawn')),
  revision integer not null default 1 check (revision > 0),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  expires_at timestamptz
);
create table public.notice_recipients (
  notice_id uuid not null references public.business_notices(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  primary key(notice_id, business_id)
);
create index notice_recipients_business_idx on public.notice_recipients(business_id, notice_id);
create table public.notice_receipts (
  notice_id uuid not null references public.business_notices(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  revision integer not null,
  confirmed_by uuid references public.profiles(id) on delete set null,
  confirmed_at timestamptz not null default now(),
  primary key(notice_id, business_id, revision)
);
create index notice_receipts_business_idx on public.notice_receipts(business_id, notice_id, revision);
create index business_notices_published_idx on public.business_notices(published_at desc) where status='published';
alter table public.business_notices enable row level security;
alter table public.notice_recipients enable row level security;
alter table public.notice_receipts enable row level security;
revoke all on public.business_notices, public.notice_recipients, public.notice_receipts from public, anon, authenticated;
grant select on public.business_notices, public.notice_recipients, public.notice_receipts to authenticated;
grant all on public.business_notices, public.notice_recipients, public.notice_receipts to service_role;

create function private.notice_business_id() returns uuid
language sql stable security definer set search_path='' as $$
  select p.business_id from public.profiles p join public.businesses b on b.id=p.business_id
  where p.id=auth.uid() and p.role='owner' and p.status='active' and not p.must_change_password
    and b.status='active' and (b.plan_expires_at is null or b.plan_expires_at>now())
    and not public.is_maintenance_mode();
$$;
revoke all on function private.notice_business_id() from public, anon, authenticated, service_role;
grant execute on function private.notice_business_id() to authenticated;
create policy notices_read on public.business_notices for select to authenticated using (
  (select public.is_super_admin()) or
  (status='published' and (select private.notice_business_id()) is not null and
    (audience='all' or exists(select 1 from public.notice_recipients r
      where r.notice_id=id and r.business_id=(select private.notice_business_id()))))
);
create policy notice_recipients_read on public.notice_recipients for select to authenticated using (
  (select public.is_super_admin()) or business_id=(select private.notice_business_id())
);
create policy notice_receipts_read on public.notice_receipts for select to authenticated using (
  (select public.is_super_admin()) or business_id=(select private.notice_business_id())
);

create function private.save_business_notice(p_id uuid, p_expected_revision integer, p_title text, p_message text,
  p_priority text, p_audience text, p_business_ids uuid[], p_publish boolean, p_expires_at timestamptz) returns uuid
language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_before public.business_notices; v_after public.business_notices;
begin
  if not public.is_super_admin() or not exists(select 1 from public.profiles where id=auth.uid() and not must_change_password) then raise exception 'UNAUTHORIZED'; end if;
  if p_title is null or length(btrim(p_title)) not between 1 and 160 or p_message is null or length(btrim(p_message)) not between 1 and 5000
    or p_priority is null or p_priority not in ('info','important','urgent') or p_audience is null or p_audience not in ('all','selected')
    or p_publish is null or (p_expires_at is not null and p_expires_at<=now()) then raise exception 'INVALID_NOTICE'; end if;
  if p_audience='selected' and (coalesce(cardinality(p_business_ids),0)=0 or cardinality(p_business_ids)>10000
    or exists(select 1 from unnest(p_business_ids) x where x is null or not exists(select 1 from public.businesses where id=x))) then raise exception 'INVALID_RECIPIENTS'; end if;
  if p_audience='all' and coalesce(cardinality(p_business_ids),0)>0 then raise exception 'INVALID_RECIPIENTS'; end if;
  if p_id is not null then
    select * into v_before from public.business_notices where id=p_id for update;
    if not found then raise exception 'NOTICE_NOT_FOUND'; end if;
    if p_expected_revision is distinct from v_before.revision then raise exception 'NOTICE_CHANGED'; end if;
    if v_before.status='withdrawn' or (v_before.status='published' and not p_publish) then raise exception 'INVALID_NOTICE_STATUS'; end if;
    update public.business_notices set title=btrim(p_title), message=btrim(p_message), priority=p_priority, audience=p_audience,
      status=case when p_publish then 'published' else 'draft' end, revision=revision+1, updated_at=now(),
      published_at=case when p_publish then coalesce(published_at,now()) else null end, expires_at=p_expires_at
    where id=p_id returning * into v_after;
    v_id:=p_id;
    delete from public.notice_recipients where notice_id=v_id;
  else
    insert into public.business_notices(title,message,priority,audience,status,created_by,published_at,expires_at)
    values(btrim(p_title),btrim(p_message),p_priority,p_audience,case when p_publish then 'published' else 'draft' end,
      auth.uid(),case when p_publish then now() else null end,p_expires_at) returning * into v_after;
    v_id:=v_after.id;
  end if;
  if p_audience='selected' then insert into public.notice_recipients(notice_id,business_id)
    select v_id,x from unnest(p_business_ids) x group by x; end if;
  insert into public.audit_logs(actor_user_id,action,entity_type,entity_id,before_data,after_data)
  values(auth.uid(),case when p_publish then 'notice.published' else 'notice.draft_saved' end,'notice',v_id::text,
    case when p_id is not null then to_jsonb(v_before) else null end,
    to_jsonb(v_after)||jsonb_build_object('business_ids',coalesce(p_business_ids,'{}'::uuid[])));
  return v_id;
end; $$;
revoke all on function private.save_business_notice(uuid,integer,text,text,text,text,uuid[],boolean,timestamptz) from public, anon, authenticated, service_role;
grant execute on function private.save_business_notice(uuid,integer,text,text,text,text,uuid[],boolean,timestamptz) to authenticated;
create function public.save_business_notice(p_id uuid, p_expected_revision integer, p_title text, p_message text,
  p_priority text, p_audience text, p_business_ids uuid[], p_publish boolean, p_expires_at timestamptz) returns uuid
language sql security invoker set search_path='' as $$ select private.save_business_notice(p_id,p_expected_revision,p_title,p_message,p_priority,p_audience,p_business_ids,p_publish,p_expires_at); $$;
revoke all on function public.save_business_notice(uuid,integer,text,text,text,text,uuid[],boolean,timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.save_business_notice(uuid,integer,text,text,text,text,uuid[],boolean,timestamptz) to authenticated;

create function private.confirm_business_notice(p_id uuid,p_revision integer) returns void
language plpgsql security definer set search_path='' as $$
declare v_business uuid:=private.notice_business_id(); v_notice public.business_notices; v_count integer;
begin
  if v_business is null then raise exception 'UNAUTHORIZED'; end if;
  select * into v_notice from public.business_notices where id=p_id for share;
  if not found or v_notice.status<>'published' or (v_notice.expires_at is not null and v_notice.expires_at<=now())
    or (v_notice.audience='selected' and not exists(select 1 from public.notice_recipients where notice_id=p_id and business_id=v_business)) then raise exception 'NOTICE_NOT_AVAILABLE'; end if;
  if p_revision is distinct from v_notice.revision then raise exception 'NOTICE_CHANGED'; end if;
  insert into public.notice_receipts(notice_id,business_id,revision,confirmed_by) values(p_id,v_business,p_revision,auth.uid()) on conflict do nothing;
  get diagnostics v_count=row_count;
  if v_count>0 then insert into public.audit_logs(business_id,actor_user_id,action,entity_type,entity_id,after_data)
    values(v_business,auth.uid(),'notice.confirmed','notice',p_id::text,jsonb_build_object('revision',p_revision)); end if;
end; $$;
revoke all on function private.confirm_business_notice(uuid,integer) from public, anon, authenticated, service_role;
grant execute on function private.confirm_business_notice(uuid,integer) to authenticated;
create function public.confirm_business_notice(p_id uuid,p_revision integer) returns void
language sql security invoker set search_path='' as $$ select private.confirm_business_notice(p_id,p_revision); $$;
revoke all on function public.confirm_business_notice(uuid,integer) from public, anon, authenticated, service_role;
grant execute on function public.confirm_business_notice(uuid,integer) to authenticated;

create function private.withdraw_business_notice(p_id uuid,p_revision integer) returns void
language plpgsql security definer set search_path='' as $$
declare v_before public.business_notices;
begin
  if not public.is_super_admin() or not exists(select 1 from public.profiles where id=auth.uid() and not must_change_password) then raise exception 'UNAUTHORIZED'; end if;
  select * into v_before from public.business_notices where id=p_id for update;
  if not found then raise exception 'NOTICE_NOT_FOUND'; end if;
  if v_before.revision is distinct from p_revision then raise exception 'NOTICE_CHANGED'; end if;
  if v_before.status='withdrawn' then return; end if;
  update public.business_notices set status='withdrawn',updated_at=now() where id=p_id;
  insert into public.audit_logs(actor_user_id,action,entity_type,entity_id,before_data,after_data)
    values(auth.uid(),'notice.withdrawn','notice',p_id::text,to_jsonb(v_before),jsonb_build_object('status','withdrawn'));
end; $$;
revoke all on function private.withdraw_business_notice(uuid,integer) from public, anon, authenticated, service_role;
grant execute on function private.withdraw_business_notice(uuid,integer) to authenticated;
create function public.withdraw_business_notice(p_id uuid,p_revision integer) returns void
language sql security invoker set search_path='' as $$ select private.withdraw_business_notice(p_id,p_revision); $$;
revoke all on function public.withdraw_business_notice(uuid,integer) from public, anon, authenticated, service_role;
grant execute on function public.withdraw_business_notice(uuid,integer) to authenticated;

create function public.list_business_notices(p_limit integer default 20,p_offset integer default 0) returns jsonb
language sql stable security invoker set search_path='' as $$
  with notices as (
    select n.*,r.confirmed_at from public.business_notices n
    left join public.notice_receipts r on r.notice_id=n.id and r.business_id=private.notice_business_id() and r.revision=n.revision
    where n.status='published' and private.notice_business_id() is not null
  ), pending as (
    select * from notices where confirmed_at is null and (expires_at is null or expires_at>now())
  ) select jsonb_build_object(
    'items',coalesce((select jsonb_agg(to_jsonb(page) order by page.published_at desc,page.id) from (
      select * from notices order by published_at desc,id limit least(greatest(coalesce(p_limit,20),0),100) offset greatest(coalesce(p_offset,0),0)
    ) page),'[]'::jsonb),
    'total',(select count(*) from notices),'unread_count',(select count(*) from pending),
    'urgent',(select to_jsonb(p) from pending p where priority='urgent' order by published_at desc,id limit 1),
    'important',(select to_jsonb(p) from pending p where priority='important' order by published_at desc,id limit 1)
  );
$$;
revoke all on function public.list_business_notices(integer,integer) from public, anon, authenticated, service_role;
grant execute on function public.list_business_notices(integer,integer) to authenticated;
notify pgrst,'reload schema';
commit;
