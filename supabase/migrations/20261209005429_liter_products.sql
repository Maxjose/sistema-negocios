begin;

set local lock_timeout = '5s';

do $$
declare
  v_relation regclass;
  v_constraint name;
begin
  foreach v_relation in array array['public.products'::regclass, 'public.sale_items'::regclass] loop
    select c.conname into strict v_constraint
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attname = 'sale_unit'
    where c.conrelid = v_relation and c.contype = 'c' and c.conkey = array[a.attnum];

    execute format('alter table %s drop constraint %I, add constraint %I check (sale_unit in (%L, %L, %L))',
      v_relation, v_constraint, v_constraint, 'unit', 'weight', 'liter');
  end loop;
end;
$$;

-- Cash, credit and legacy sale entry points share this resolver.
do $$
declare
  v_definition text;
  v_updated text;
begin
  v_definition := pg_get_functiondef('private.resolve_sale_lines(jsonb,uuid,boolean)'::regprocedure);
  v_updated := replace(v_definition,
    $old$v_divisor := case when v_product.sale_unit = 'weight' then 1000 else 1 end;$old$,
    $new$v_divisor := case when v_product.sale_unit in ('weight', 'liter') then 1000 else 1 end;$new$);
  if v_updated = v_definition then raise exception 'SALE_MEASURE_DIVISOR_CHANGED'; end if;
  execute v_updated;

  v_definition := pg_get_functiondef('public.business_report(date,date)'::regprocedure);
  v_updated := replace(v_definition, $old$      'units_sold', coalesce($old$,
    $new$      'volume_sold_l', coalesce((select sum(si.quantity) / 1000.0
        from public.sale_items si join public.sales sx on sx.id = si.sale_id
        where si.sale_unit = 'liter' and sx.business_id = v_business_id and sx.status = 'completed'
          and sx.sold_at >= v_from and sx.sold_at < v_until), 0),
      'units_sold', coalesce($new$);
  if v_updated = v_definition then raise exception 'REPORT_VOLUME_SUMMARY_CHANGED'; end if;

  v_definition := replace(v_updated, $old$case when si.sale_unit = 'weight' then 1000.0 else 1 end$old$,
    $new$case when si.sale_unit in ('weight', 'liter') then 1000.0 else 1 end$new$);
  if v_updated = v_definition then raise exception 'REPORT_VOLUME_RANKING_CHANGED'; end if;

  v_updated := replace(v_definition, $old$case when p.sale_unit = 'weight' then 1000 else 1 end$old$,
    $new$case when p.sale_unit in ('weight', 'liter') then 1000 else 1 end$new$);
  if v_updated = v_definition then raise exception 'REPORT_VOLUME_STOCK_CHANGED'; end if;
  execute v_updated;
end;
$$;

notify pgrst, 'reload schema';

commit;
