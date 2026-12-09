import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const rows = async (sql, params=[]) => (await db.query(sql,params)).rows;
const scalar = async (sql, params=[]) => Object.values((await rows(sql,params))[0])[0];
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const owner=id(1),seller=id(2),otherSeller=id(3),admin=id(4),business=id(5),other=id(6),product=id(7),otherProduct=id(8),method=id(9),customer=id(10);
const asUser = async user => { await db.exec("reset role"); await rows("select set_config('request.jwt.claim.sub',$1,false)",[user]); await db.exec("set role authenticated"); };
const items=JSON.stringify([{product_id:product,quantity:500,sale_unit:"weight"}]);
const payments=amount=>JSON.stringify([{payment_method_id:method,amount}]);
const sell=(discount=0)=>scalar("select public.confirm_sale_v3($1::jsonb,$2::jsonb,null,$3,null)",[items,payments(5-discount),discount]);
const confirmWithCash = (payments, currency = "USD") => scalar(
  "select public.confirm_sale_v4($1::jsonb,$2::jsonb,null,0,null,$3)",
  [items, JSON.stringify(payments), currency],
);
let preCashFingerprint;
try {
  await db.exec(`create role authenticated; create role anon; create role service_role bypassrls;
    create schema auth; create schema storage;
    create table auth.users(id uuid primary key); create table auth.sessions(id uuid primary key,user_id uuid);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key,bucket_id text,name text);
    create function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1,'/') $$;`);
  for (const file of (await readdir("supabase/migrations")).filter(x=>x.endsWith(".sql")).sort()) {
    if (file.endsWith("_cash_change.sql")) preCashFingerprint = await scalar("select public.backup_schema_fingerprint()");
    await db.exec((await readFile(`supabase/migrations/${file}`,"utf8")).replace("create extension if not exists pgcrypto;",""));
  }
  await db.exec("grant usage on schema public to authenticated; grant select,insert,update,delete on all tables in schema public to authenticated; grant usage on all sequences in schema public to authenticated;");
  await rows("insert into auth.users(id) values($1),($2),($3),($4)",[owner,seller,otherSeller,admin]);
  await rows("insert into public.businesses(id,name,plan_tier,plan_expires_at,enable_customers,enable_credits) values($1,'One','unlimited',null,true,true),($2,'Two','unlimited',null,true,true)",[business,other]);
  await rows("insert into public.profiles(id,business_id,full_name,role,must_change_password) values($1,$2,'Owner','owner',false),($3,$2,'Seller','seller',false),($4,$5,'Other seller','seller',false),($6,null,'Admin','super_admin',false)",[owner,business,seller,otherSeller,other,admin]);
  await rows("insert into public.products(id,business_id,name,sale_unit,sale_price,cost_price,stock_quantity) values($1,$2,'Cheese','weight',10,6,10000),($3,$4,'Other','unit',20,5,100)",[product,business,otherProduct,other]);
  const transfer = id(11);
  await rows("insert into public.payment_methods(id,business_id,name,is_cash) values($1,$2,'Efectivo',true),($3,$2,'Transferencia',false)",[method,business,transfer]);
  await rows("insert into public.customers(id,business_id,name) values($1,$2,'Customer')",[customer,business]);
  await asUser(owner);
  const ownerSale=await sell();
  const exactSale = await confirmWithCash([{ payment_method_id: method, amount: 5 }]);
  assert.equal(Number(await scalar("select change_given from public.sale_payments where sale_id=$1",[exactSale])),0);
  assert.equal(await scalar("select cash_received from public.sale_payments where sale_id=$1",[ownerSale]),null);
  assert.equal((await rows("select full_name from public.profiles where id=$1",[seller])).length,1);
  await asUser(seller);
  const adminUpdate = (businessId, userId, active) => rows(
    "select public.admin_update_business_seller($1,$2,'Seller', $3,false,false)",
    [businessId, userId, active],
  );
  await assert.rejects(adminUpdate(business, seller, false), /UNAUTHORIZED/);
  assert.equal(await scalar("select public.current_business_id()"),null);
  for(const table of ["businesses","products","sales","sale_items","categories","customers","receivables"]) assert.equal((await rows(`select * from public.${table}`)).length,0,table);
  const context=await scalar("select public.seller_business_context()");
  assert.equal(context.name,"One"); assert.equal("global_markup_percent" in context,false);
  await assert.rejects(rows("insert into public.products(business_id,name,sale_price) values($1,'Hack',1)",[business]),/row-level security|UNAUTHORIZED/);
  assert.equal((await rows("update public.profiles set can_discount=true where id=$1 returning id",[seller])).length,0);
  const pos=await scalar("select public.seller_pos_data()");
  assert.equal(pos.methods.find(item => item.id === method).is_cash,true);
  assert.equal(pos.products.length,1); assert.equal(pos.products[0].name,"Cheese");
  assert.equal(pos.products[0].sale_price,"10.0000");
  assert.equal("cost_price" in pos.products[0],false); assert.equal("markup_percent" in pos.products[0],false);
  assert.equal(pos.features.allow_discounts,false); assert.equal(pos.features.enable_credits,false);
  const sale=await sell();
  const detail=(await scalar("select public.seller_sales(null,null,$1)",[sale]))[0];
  assert.equal(detail.created_by,seller); assert.equal(detail.seller_name,"Seller");
  assert.equal(detail.total,5); assert.equal(detail.sale_items[0].quantity,500);
  assert.equal(detail.sale_items[0].unit_price,"10.0000");
  assert.equal("total_cost" in detail,false); assert.equal("gross_profit" in detail,false);
  assert.equal("unit_cost" in detail.sale_items[0],false);
  assert.deepEqual(await scalar("select public.seller_sales(null,null,$1)",[ownerSale]),[]);
  const mixed = [{ payment_method_id: transfer, amount: 2 }, { payment_method_id: method, amount: 3, cash_received: 10 }];
  const mixedSale = await confirmWithCash(mixed);
  const mixedReceipt = (await scalar("select public.seller_sales(null,null,$1)",[mixedSale]))[0];
  assert.equal(mixedReceipt.total,5);
  assert.deepEqual(mixedReceipt.sale_payments.map(({ amount, cash_received, change_given, cash_currency }) =>
    [amount, cash_received, change_given, cash_currency]).sort((a,b) => a[0] - b[0]), [[2,null,null,null],[3,10,7,"USD"]]);
  const stockAfterMixed = (await scalar("select public.seller_pos_data()")).products[0].stock_quantity;
  await assert.rejects(confirmWithCash([{ payment_method_id: transfer, amount: 5, cash_received: 10 }]), /INVALID_CASH_PAYMENT/);
  await assert.rejects(confirmWithCash([{ payment_method_id: method, amount: 5, cash_received: 4.99 }]), /INVALID_CASH_PAYMENT/);
  await assert.rejects(confirmWithCash([{ payment_method_id: method, amount: 5, cash_received: 5.001 }]), /INVALID_CASH_PAYMENT/);
  await assert.rejects(confirmWithCash([{ payment_method_id: method, amount: 6, cash_received: 10 }]), /PAYMENT_TOTAL_MISMATCH/);
  await assert.rejects(confirmWithCash(mixed, "VES"), /SALE_CURRENCY_CHANGED/);
  assert.equal((await scalar("select public.seller_pos_data()")).products[0].stock_quantity,stockAfterMixed);
  await assert.rejects(sell(1),/SELLER_DISCOUNTS_DISABLED/);
  await assert.rejects(rows("select public.confirm_sale($1::jsonb,$2,1,null)",[items,method]),/SELLER_DISCOUNTS_DISABLED/);
  await assert.rejects(rows("select public.confirm_sale_v2($1::jsonb,$2::jsonb,1,null)",[items,payments(4)]),/SELLER_DISCOUNTS_DISABLED/);
  await assert.rejects(rows("select public.confirm_credit_sale($1::jsonb,$2,current_date+1,0,null)",[items,customer]),/SELLER_CREDITS_DISABLED/);
  await assert.rejects(rows("select public.void_sale($1,'Hack')",[sale]),/UNAUTHORIZED/);
  await assert.rejects(rows("select public.business_report(current_date,current_date)"),/UNAUTHORIZED/);
  await assert.rejects(rows("select public.set_global_markup(100)"),/UNAUTHORIZED/);
  await assert.rejects(rows("select public.update_team_member($1,'Hack',true,true,true)",[seller]),/UNAUTHORIZED/);
  await asUser(owner);
  await assert.rejects(rows("select public.update_team_member($1,'Other',true,true,true)",[otherSeller]),/MEMBER_NOT_FOUND/);
  await assert.rejects(adminUpdate(business, seller, false), /UNAUTHORIZED/);
  await rows("select public.update_team_member($1,'Seller',true,true,true)",[seller]);
  await asUser(seller);
  await sell(1);
  await rows("select public.confirm_credit_sale($1::jsonb,$2,current_date+1,0,null)",[items,customer]);
  await asUser(otherSeller);
  assert.deepEqual(await scalar("select public.seller_sales(null,null,$1)",[sale]),[]);
  await assert.rejects(sell(),/INVALID_PAYMENT_METHOD|PRODUCT_NOT_AVAILABLE/);
  await db.exec("reset role");
  await rows("insert into auth.sessions(id,user_id) values($1,$2)",[id(20),seller]);
  await asUser(admin);
  await assert.rejects(adminUpdate(business, otherSeller, false), /MEMBER_NOT_FOUND/);
  await assert.rejects(adminUpdate(business, owner, false), /MEMBER_NOT_FOUND/);
  await adminUpdate(business, seller, false);
  await asUser(seller);
  await assert.rejects(sell(),/UNAUTHORIZED/);
  await assert.rejects(rows("select public.seller_pos_data()"),/UNAUTHORIZED/);
  await db.exec("reset role");
  assert.equal(await scalar("select count(*) from auth.sessions where user_id=$1",[seller]),0);
  assert.equal(await scalar("select created_by from public.sales where id=$1",[sale]),seller);
  assert.deepEqual((await rows("select status, can_discount, can_credit from public.profiles where id=$1",[seller]))[0], {status:"inactive",can_discount:false,can_credit:false});
  assert.equal(await scalar("select count(*) from public.audit_logs where actor_user_id=$1 and business_id=$2 and entity_id=$3 and action='team.member_updated'",[admin,business,seller]),1);
  await asUser(admin);
  await adminUpdate(business, seller, true);
  assert.equal(await scalar("select status from public.profiles where id=$1",[seller]),"active");
  await db.exec("reset role");
  await rows("update public.profiles set status='active',must_change_password=true where id=$1",[seller]);
  await asUser(seller); await assert.rejects(sell(),/UNAUTHORIZED/);
  await db.exec("reset role");
  await rows("update public.profiles set must_change_password=false where id=$1",[seller]);
  await rows("update public.businesses set plan_expires_at=now()-interval '1 day' where id=$1",[business]);
  await asUser(seller); await assert.rejects(sell(),/UNAUTHORIZED/);
  await db.exec("reset role");
  await rows("update public.businesses set plan_expires_at=null where id=$1",[business]);
  await rows("update public.platform_settings set maintenance_mode=true where id");
  await asUser(seller); await assert.rejects(sell(),/MAINTENANCE_MODE/);
  await db.exec("reset role");
  await rows("update public.platform_settings set maintenance_mode=false where id");

  // The Auth account is created only by the trusted server; SQL derives its
  // tenant from the live owner's profile rather than trusting form data.
  const newSeller=id(30);
  await rows("insert into auth.users(id) values($1)",[newSeller]);
  await db.exec("grant usage on schema public to service_role; grant select,insert,update on public.profiles,public.businesses,public.audit_logs to service_role; grant usage on all sequences in schema public to service_role; set role service_role;");
  await rows("select public.register_team_member($1,$2,'New Seller',false,false)",[owner,newSeller]);
  await db.exec("reset role");
  assert.equal(await scalar("select business_id from public.profiles where id=$1",[newSeller]),business);

  // Restore data, but keep the seller's current security state/permissions.
  await rows("select set_config('request.jwt.claim.sub',$1,false)",[admin]);
  const snapshot=await scalar("select public.export_business_backup($1,$2)",[admin,business]);
  const schemas=await scalar("select public.backup_team_schema_versions()");
  assert.equal(schemas.previous,preCashFingerprint);
  assert.notEqual(schemas.current,schemas.previous);
  await rows("update public.profiles set status='inactive',can_discount=false,can_credit=false where id=$1",[seller]);
  const lock=await scalar("select public.begin_backup_restore($1,$2)",[admin,business]);
  await rows(`insert into public.business_backups(id,business_id,scope,kind,status,label,storage_path,created_by,restore_token)
    values($1,$2,'business','manual','ready','Test','original',$3,null),($4,$2,'business','safety','ready','Safety','safety',$3,$5)`,[id(31),business,admin,id(32),lock.token]);
  const forged=structuredClone(snapshot); forged.data.profiles.find(p=>p.id===seller).business_id=other;
  await assert.rejects(rows("select public.restore_business_backup($1,$2,$3,$4,$5::jsonb)",[admin,lock.token,id(31),id(32),JSON.stringify(forged)]),/BACKUP_USERS_CHANGED/);
  await rows("select public.restore_business_backup($1,$2,$3,$4,$5::jsonb)",[admin,lock.token,id(31),id(32),JSON.stringify(snapshot)]);
  await rows("select public.finish_backup_restore($1,$2)",[admin,lock.token]);
  assert.deepEqual((await rows("select status,can_discount,can_credit from public.profiles where id=$1",[seller]))[0],{status:"inactive",can_discount:false,can_credit:false});
  assert.equal(await scalar("select created_by from public.sales where id=$1",[sale]),seller);
  assert.equal(Number(await scalar("select change_given from public.sale_payments where sale_id=$1 and payment_method_id=$2",[mixedSale,method])),7);

  // Revoked JWTs cannot resume operating after the employee is reactivated.
  await rows("update public.profiles set status='active' where id=$1",[seller]);
  await rows("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({ session_id:id(20) })]);
  await asUser(seller);
  assert.equal(await scalar("select public.business_session_active()"),false);
  await assert.rejects(sell(),/UNAUTHORIZED/);
  assert.equal(await scalar("select public.seller_business_context()"),null);
  await db.exec("reset role");
  await rows("select set_config('request.jwt.claims','',false)");
  await db.exec("set role anon");
  await assert.rejects(rows("select public.seller_pos_data()"),/permission denied/);
  await assert.rejects(confirmWithCash(mixed),/permission denied/);
  await assert.rejects(adminUpdate(business, seller, false), /permission denied/);
  await assert.rejects(rows("select public.register_team_member($1,$2,'Hack',true,true)",[owner,newSeller]),/permission denied/);
  console.log("Team SQL passed: tenant isolation, protected costs, own sales, all legacy sale RPC permissions, owner access, weight, credit, deactivation, plan and maintenance.");
} catch (error) {
  console.error(error.message, error.where ?? "");
  process.exitCode=1;
} finally { await db.close(); }
