import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
const db = new PGlite();
const rows = async (sql, params = []) => (await db.query(sql, params)).rows;
const scalar = async (sql, params = []) => Object.values((await rows(sql, params))[0])[0];
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const admin=id(1), owner=id(2), business=id(3), other=id(4), otherOwner=id(5), fixed=id(6), individual=id(7), global=id(8), weighted=id(9), method=id(10);
let priorFingerprint;
try {
  await db.exec(`create role authenticated; create role anon; create role service_role bypassrls;
    create schema auth; create schema storage;
    create table auth.users(id uuid primary key); create table auth.sessions(id uuid primary key, user_id uuid);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(id uuid primary key, bucket_id text, name text);
    create function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1, '/') $$;`);
  for (const file of (await readdir("supabase/migrations")).filter((file) => file.endsWith(".sql")).sort()) {
    if (file.endsWith("_sale_price_precision.sql")) priorFingerprint = await scalar("select public.backup_schema_fingerprint()");
    await db.exec((await readFile(`supabase/migrations/${file}`, "utf8")).replace("create extension if not exists pgcrypto;", ""));
  }
  await db.exec(`grant usage on schema public to service_role; grant all on all sequences in schema public to service_role;
    do $$ declare t text; begin for t in select tablename from pg_tables where schemaname='public' and tablename not in ('business_backups','backup_operation') loop
      execute format('grant select, insert, update, delete on public.%I to service_role',t);
    end loop; end $$;`);
  await rows("insert into auth.users(id) values($1),($2),($3)",[admin,owner,otherOwner]);
  await rows("insert into public.businesses(id,name,plan_tier,plan_expires_at,enable_credits,enable_customers) values($1,'Pricing QA','unlimited',null,true,true),($2,'Other','unlimited',null,false,false)",[business,other]);
  await rows("insert into public.profiles(id,business_id,full_name,role,must_change_password) values($1,null,'Admin','super_admin',false),($2,$3,'Owner','owner',false),($4,$5,'Other','owner',false)",[admin,owner,business,otherOwner,other]);
  await rows("insert into public.products(id,business_id,name,cost_price,sale_price,stock_quantity) values($1,$2,'Fixed',10,19,100)",[fixed,business]);
  assert.equal(await scalar("select pricing_mode from public.products where id=$1",[fixed]),'fixed');
  await rows("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  await db.exec("grant usage on schema public to authenticated; grant select,insert,update on public.products to authenticated; grant select on public.businesses,public.profiles,public.platform_settings,public.sales,public.sale_items to authenticated;");
  await db.exec("set role authenticated");
  await assert.rejects(rows("insert into public.products(business_id,name,cost_price,sale_price,pricing_mode) values($1,'Unset',10,99,'global')",[business]),/GLOBAL_MARKUP_NOT_CONFIGURED/);
  await rows("select public.set_global_markup(30)");
  assert.equal(Number(await scalar("select global_markup_percent from public.businesses where id=$1",[business])),30);
  await rows("insert into public.products(id,business_id,name,cost_price,sale_price,pricing_mode,markup_percent,stock_quantity) values($1,$2,'Individual',10,999,'individual',20,100)",[individual,business]);
  await rows("insert into public.products(id,business_id,name,cost_price,sale_price,pricing_mode,stock_quantity) values($1,$2,'Global',10,999,'global',100),($3,$2,'Weight',6,999,'global',10000)",[global,business,weighted]);
  // Unit immutability requires creating the weighted product correctly.
  await db.exec("reset role");
  await rows("delete from public.products where id=$1",[weighted]);
  await rows("insert into public.products(id,business_id,name,cost_price,sale_price,pricing_mode,stock_quantity,sale_unit) values($1,$2,'Weight',6,999,'global',10000,'weight')",[weighted,business]);
  await rows("insert into public.products(business_id,name,cost_price,sale_price,pricing_mode,is_active) values($1,'Inactive',10,0,'global',false)",[business]);
  await rows("select set_config('request.jwt.claim.sub',$1,false)",[admin]);
  await rows("insert into public.products(business_id,name,cost_price,sale_price) values($1,'Foreign',10,17)",[other]);
  await rows("insert into public.payment_methods(id,business_id,name) values($1,$2,'Cash')",[method,business]);
  await rows("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  await db.exec("set role authenticated");
  assert.equal(Number(await scalar("select sale_price from public.products where id=$1",[individual])),12);
  assert.equal(Number(await scalar("select sale_price from public.products where id=$1",[global])),13);
  await rows("update public.products set sale_price=999 where id=$1",[global]);
  assert.equal(Number(await scalar("select sale_price from public.products where id=$1",[global])),13);
  const sale = await scalar("select public.confirm_sale_v3($1::jsonb,$2::jsonb,null,0,null)", [JSON.stringify([{product_id:global,quantity:1,sale_unit:'unit'},{product_id:weighted,quantity:500,sale_unit:'weight'}]),JSON.stringify([{payment_method_id:method,amount:16.90}])]);
  await rows("select public.set_global_markup(50)");
  assert.equal(Number(await scalar("select sale_price from public.products where id=$1",[global])),15);
  assert.equal(Number(await scalar("select sale_price from public.products where id=$1",[weighted])),9);
  assert.equal(Number(await scalar("select sale_price from public.products where id=$1",[individual])),12);
  assert.equal(Number(await scalar("select sale_price from public.products where id=$1",[fixed])),19);
  assert.equal(Number(await scalar("select sale_price from public.products where name='Inactive'")),15);
  assert.equal(Number(await scalar("select total from public.sales where id=$1",[sale])),16.90);
  assert.equal(Number(await scalar("select unit_price from public.sale_items where sale_id=$1 and product_id=$2",[sale,global])),13);
  await rows("update public.products set cost_price=20 where id=$1",[global]);
  assert.equal(Number(await scalar("select sale_price from public.products where id=$1",[global])),30);
  await rows("update public.products set cost_price=20 where id=$1",[individual]);
  assert.equal(Number(await scalar("select sale_price from public.products where id=$1",[individual])),24);
  await rows("update public.products set pricing_mode='fixed',sale_price=21 where id=$1",[global]);
  await rows("select public.set_global_markup(60)");
  assert.equal(Number(await scalar("select sale_price from public.products where id=$1",[global])),21);
  await rows("update public.products set pricing_mode='global' where id=$1",[global]);
  assert.equal(Number(await scalar("select sale_price from public.products where id=$1",[global])),32);
  await rows("insert into public.products(business_id,name,cost_price,sale_price,pricing_mode) values($1,'New linked',10,0,'global')",[business]);
  assert.equal(Number(await scalar("select sale_price from public.products where name='New linked'")),16);
  await rows("insert into public.products(business_id,name,cost_price,sale_price,pricing_mode,markup_percent) values($1,'Rounded',0.05,0,'individual',10),($1,'Zero',0,99,'individual',30)",[business]);
  assert.equal(await scalar("select sale_price::text from public.products where name='Rounded'"),"0.0550");
  await rows("update public.products set sale_price = 0.1234 where id=$1",[fixed]);
  await db.exec("reset role");
  const pack = id(11);
  await rows("insert into public.product_presentations(id,business_id,product_id,name,units_per_presentation,sale_price) values($1,$2,$3,'Pack',4,0.4321)",[pack,business,fixed]);
  await db.exec("set role authenticated");
  const precisionSale = await scalar("select public.confirm_pos_sale($1::jsonb,$2::jsonb,null,null,0,null,'USD','[]'::jsonb)", [
    JSON.stringify([
      { product_id: fixed, quantity: 10, sale_unit: "unit", unit_price: "0.1234" },
      { product_id: fixed, quantity: 1, sale_unit: "unit", unit_price: "0.4321", presentation_id: pack, units_per_presentation: 4 },
    ]),
    JSON.stringify([{payment_method_id:method,amount:1.66}]),
  ]);
  assert.deepEqual(await rows("select unit_price::text, subtotal::text from public.sale_items where sale_id=$1 order by unit_price",[precisionSale]), [
    { unit_price: "0.1234", subtotal: "1.23" },
    { unit_price: "0.4321", subtotal: "0.43" },
  ]);
  assert.equal(Number(await scalar("select sale_price from public.products where name='Zero'")),0);
  await assert.rejects(rows("select public.set_global_markup(-1)"),/INVALID_MARKUP/);
  await assert.rejects(rows("select public.set_global_markup(30.001)"),/INVALID_MARKUP/);
  await assert.rejects(rows("insert into public.products(business_id,name,cost_price,sale_price,pricing_mode) values($1,'Foreign insert',10,0,'global')",[other]),/UNAUTHORIZED/);
  await rows("select set_config('request.jwt.claim.sub',$1,false)",[otherOwner]);
  await rows("select public.set_global_markup(40)");
  assert.equal(Number(await scalar("select sale_price from public.products where name='Foreign'")),17);
  await db.exec("reset role");
  assert.equal(Number(await scalar("select global_markup_percent from public.businesses where id=$1",[business])),60);
  await rows("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  await rows("insert into public.products(business_id,name,cost_price,sale_price,pricing_mode) values($1,'Overflow',500000000000,0,'global')",[business]);
  await db.exec("set role authenticated");
  await assert.rejects(rows("select public.set_global_markup(200)"),/numeric field overflow/);
  await db.exec("reset role");
  assert.equal(Number(await scalar("select global_markup_percent from public.businesses where id=$1",[business])),60);
  assert.equal(Number(await scalar("select sale_price from public.products where id=$1",[global])),32);
  assert.ok(Number(await scalar("select count(*) from public.audit_logs where action='business.pricing_updated'"))>=4);
  const juice = id(12), customer = id(13);
  const report = () => scalar("select public.business_report(current_date - 1, current_date + 1)");
  const originalInventoryValue = (await report()).inventory.cost_value;
  await rows("insert into public.products(id,business_id,name,cost_price,sale_price,stock_quantity,sale_unit) values($1,$2,'Juice',1.2345,2.3456,2500,'liter')",[juice,business]);
  await rows("insert into public.customers(id,business_id,name) values($1,$2,'Customer')",[customer,business]);
  await assert.rejects(rows("update public.products set sale_unit='unit' where id=$1",[juice]),/SALE_UNIT_IMMUTABLE/);
  await assert.rejects(rows("insert into public.product_presentations(business_id,product_id,name,units_per_presentation,sale_price) values($1,$2,'Pack',4,2)",[business,juice]),/PRESENTATIONS_REQUIRE_UNIT_PRODUCT/);
  await db.exec("set role authenticated");
  const volumeItems = quantity => JSON.stringify([{product_id:juice,quantity,sale_unit:"liter",unit_price:"2.3456"}]);
  const cashVolume = await scalar("select public.confirm_pos_sale($1::jsonb,$2::jsonb,null,null,0,null,'USD','[]'::jsonb)", [
    volumeItems(500), JSON.stringify([{payment_method_id:method,amount:1.17}]),
  ]);
  assert.deepEqual((await rows("select quantity,sale_unit,unit_price::text,subtotal::text,gross_profit::text from public.sale_items where sale_id=$1",[cashVolume]))[0],
    { quantity: 500, sale_unit: "liter", unit_price: "2.3456", subtotal: "1.17", gross_profit: "0.55" });
  const creditVolume = await scalar("select public.confirm_pos_sale($1::jsonb,'[]'::jsonb,$2,current_date+2,0,null,'USD','[]'::jsonb)", [
    volumeItems(1250), customer,
  ]);
  assert.equal(await scalar("select total::text from public.sales where id=$1",[creditVolume]),"2.93");
  assert.equal(await scalar("select stock_quantity from public.products where id=$1",[juice]),750);
  await rows("select public.void_sale($1,'Test return')",[cashVolume]);
  assert.equal(await scalar("select stock_quantity from public.products where id=$1",[juice]),1250);
  const volumeReport = await report();
  assert.equal(volumeReport.summary.volume_sold_l,1.25);
  assert.equal(volumeReport.top_products.find(row => row.product_name === "Juice").units,1.25);
  assert.ok(Math.abs(volumeReport.inventory.cost_value - originalInventoryValue - 1.543125) < 1e-8);
  await db.exec("reset role");
  assert.equal(await scalar("select public.backup_schema_fingerprint()"),priorFingerprint);
  const schemas=await scalar("select public.backup_pricing_schema_versions()");
  assert.notEqual(schemas.current, schemas.legacy);
  assert.equal(schemas.current, await scalar("select public.backup_schema_fingerprint()"));
  const snapshot=await scalar("select public.export_business_backup($1,$2)",[admin,business]);
  assert.equal(snapshot.data.products.find(p=>p.id===global).pricing_mode,'global');
  assert.equal(snapshot.data.products.find(p=>p.id===juice).sale_price,"2.3456");
  assert.equal(snapshot.data.sale_items.find(item=>item.sale_id===creditVolume).sale_unit,"liter");
  await rows("update public.products set stock_quantity=0 where id=$1",[juice]);
  await rows("update public.businesses set global_markup_percent=25 where id=$1",[business]);
  const lock=await scalar("select public.begin_backup_restore($1,$2)",[admin,business]);
  const register=async (backupId,kind,token=null)=>rows("insert into public.business_backups(id,business_id,scope,kind,status,label,storage_path,created_by,restore_token) values($1,$2,'business',$3,'ready','Pricing test',$4,$5,$6)",[backupId,business,kind,backupId,admin,token]);
  await register(id(100),'manual'); await register(id(101),'safety',lock.token);
  await rows("select public.restore_business_backup($1,$2,$3,$4,$5::jsonb)",[admin,lock.token,id(100),id(101),JSON.stringify(snapshot)]);
  await rows("select public.finish_backup_restore($1,$2)",[admin,lock.token]);
  assert.equal(await scalar("select stock_quantity from public.products where id=$1",[juice]),1250);
  assert.equal(await scalar("select unit_price::text from public.sale_items where sale_id=$1",[creditVolume]),"2.3456");
  assert.equal(Number(await scalar("select global_markup_percent from public.businesses where id=$1",[business])),60);
  assert.equal(Number(await scalar("select sale_price from public.products where id=$1",[global])),32);
  assert.equal(await scalar("select pricing_mode from public.products where id=$1",[individual]),'individual');
  assert.equal(Number(await scalar("select total from public.sales where id=$1",[sale])),16.90);
  await rows("select set_config('request.jwt.claim.sub','',false)");
  await db.exec("set role authenticated");
  await assert.rejects(rows("select public.set_global_markup(50)"),/UNAUTHORIZED/);
  await assert.rejects(rows("select public.backup_pricing_schema_versions()"),/permission denied/);
  await db.exec("reset role");
  console.log('Pricing SQL checks passed: fixed/individual/global, future/existing/inactive products, cost changes, weighted historic sale, rounding, zero, isolation, permissions, overflow rollback, audit, liter cash/credit sales, void, reporting and backup restore.');
} catch (error) { console.error(error.message, error.query ?? ''); process.exitCode=1; }
finally { await db.close(); }
