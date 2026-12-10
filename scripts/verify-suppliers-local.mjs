// The module and both backup formats are exercised against isolated PostgreSQL.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const rows = async (sql, parameters = []) => (await db.query(sql, parameters)).rows;
const scalar = async (sql, parameters = []) => Object.values((await rows(sql, parameters))[0])[0];
const id = (number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const [business, other, owner, otherOwner, seller, admin, unit, weight, liter, foreignProduct, method, foreignMethod] =
  Array.from({ length: 12 }, (_, index) => id(index + 1));

async function asUser(user) {
  await db.exec("reset role");
  await rows("select set_config('request.jwt.claim.sub', $1, false)", [user ?? ""]);
  if (user) await db.exec("set role authenticated");
}
const save = (operation, supplier, values = {}) => scalar(
  "select public.save_supplier($1, $2::jsonb, $3)", [supplier, JSON.stringify(values), operation],
);
const buy = (request, supplier, invoice, items, type = "credit", due = "2026-02-01") => scalar(
  "select public.confirm_purchase($1, $2, $3, '2026-01-01', $4, $5, null, $6::jsonb)",
  [request, supplier, invoice, type, due, JSON.stringify(items)],
);
const pay = (request, account, amount, paymentMethod = method) => scalar(
  "select public.record_payable_payment($1, $2, $3, $4, 'Referencia 123')",
  [request, account, amount, paymentMethod],
);
const exportBackup = () => scalar("select public.export_business_backup($1, $2)", [admin, business]);
const fixtureTables = ["suppliers", "purchases", "purchase_items", "payables", "payable_payments"];
let nextBackup = 100;

async function registerBackup(snapshot, kind, token = null) {
  const backupId = id(nextBackup++);
  await rows(`insert into public.business_backups
    (id, business_id, scope, kind, status, label, storage_path, schema_fingerprint, captured_at, created_by, restore_token)
    values ($1, $2, 'business', $3, 'ready', 'QA', ($1::uuid)::text, $4, $5, $6, $7)`,
  [backupId, business, kind, snapshot.schema, snapshot.captured_at, admin, token]);
  return backupId;
}

const restore = (token, backup, safety, snapshot) => rows(
  "select public.restore_business_backup($1, $2, $3, $4, $5::jsonb)",
  [admin, token, backup, safety, JSON.stringify(snapshot)],
);
const line = (product_id, sale_unit, quantity, unit_cost, update_cost = false) => (
  { product_id, sale_unit, quantity, unit_cost, update_cost }
);

try {
  await db.exec(`create role authenticated; create role anon; create role service_role bypassrls;
    create schema auth; create schema storage;
    create table auth.users(id uuid primary key);
    create table auth.sessions(id uuid primary key, user_id uuid);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(id uuid primary key, bucket_id text, name text);
    create function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1, '/') $$;
    grant usage on schema auth to authenticated;`);
  const migrations = (await readdir("supabase/migrations")).filter((file) => file.endsWith(".sql")).sort();
  const moduleMigration = migrations.find((file) => file.endsWith("_suppliers_purchases_payables.sql"));
  const apply = async (file) => db.exec(
    (await readFile(`supabase/migrations/${file}`, "utf8")).replace("create extension if not exists pgcrypto;", ""),
  );
  for (const file of migrations.slice(0, migrations.indexOf(moduleMigration))) await apply(file);
  await db.exec("grant select, insert, update, delete on all tables in schema public to authenticated; grant usage on all sequences in schema public to authenticated;");
  await rows("insert into auth.users(id) values ($1),($2),($3),($4)", [owner, otherOwner, seller, admin]);
  await rows(`insert into public.businesses(id,name,plan_tier,plan_expires_at,use_stock,global_markup_percent)
    values($1,'Mi negocio','unlimited',null,true,25),($2,'Otro negocio','unlimited',null,false,null)`, [business, other]);
  await rows(`insert into public.profiles(id,business_id,full_name,role,must_change_password)
    values($1,$2,'Dueño','owner',false),($3,$4,'Otro dueño','owner',false),($5,$2,'Vendedor','seller',false),($6,null,'Admin','super_admin',false)`,
  [owner, business, otherOwner, other, seller, admin]);
  await rows(`insert into public.products(id,business_id,name,sale_unit,pricing_mode,cost_price,sale_price,stock_quantity)
    values($1,$2,'Unidad','unit','fixed',2,5,3),($3,$2,'Peso','weight','global',2,0,1000),
    ($4,$2,'Volumen','liter','fixed',1,4,2000),($5,$6,'Ajeno','unit','fixed',1,2,10)`,
  [unit, business, weight, liter, foreignProduct, other]);
  await rows("insert into public.payment_methods(id,business_id,name) values($1,$2,'Transferencia'),($3,$4,'Efectivo')",
    [method, business, foreignMethod, other]);
  const previous = await exportBackup();
  await apply(moduleMigration);
  for (const file of migrations.slice(migrations.indexOf(moduleMigration) + 1)) await apply(file);
  const schemas = await scalar("select public.backup_team_schema_versions()");
  assert.equal(schemas.supplierPrevious, previous.schema);
  assert.notEqual(schemas.current, previous.schema);

  await asUser(owner);
  await assert.rejects(save("create", null, { name: "Desactivado" }), /SUPPLIERS_DISABLED/);
  await asUser(null);
  assert.equal(await scalar("select has_function_privilege('anon','public.save_supplier(uuid,jsonb,text)','EXECUTE')"), false);
  await rows("update public.businesses set enable_suppliers = true");
  await asUser(otherOwner);
  const foreignSupplier = await save("create", null, { name: "Proveedor ajeno" });
  await buy(id(19), foreignSupplier, "A-01", [line(foreignProduct, "unit", 5, "2.3456", true)], "cash", null);
  assert.equal(await scalar("select stock_quantity from public.products where id = $1", [foreignProduct]), 10);
  assert.equal(await scalar("select cost_price from public.products where id = $1", [foreignProduct]), "2.3456");

  await asUser(owner);
  const supplier = await save("create", null, { name: "Distribuidora", phone: "+584121234567" });
  const unused = await save("create", null, { name: "Sin historial" });
  await save("delete", unused);
  await save("update", supplier, { name: "Distribuidora Central", tax_id: "J-123" });
  assert.equal(await scalar("select count(*)::int from public.suppliers"), 1);
  await assert.rejects(rows("insert into public.suppliers(business_id,name) values($1,'Directo')", [business]), /permission denied/);
  await assert.rejects(rows("update public.products set supplier_id=$1 where id=$2", [foreignSupplier, unit]), /SUPPLIER_UNAVAILABLE/);
  await rows("update public.products set supplier_id = $1 where id = $2", [supplier, unit]);
  await assert.rejects(save("delete", supplier), /foreign key/);
  await save("status", supplier, { is_active: false });
  await assert.rejects(buy(id(20), supplier, "INV-00", [line(unit, "unit", 1, "3.30")]), /SUPPLIER_UNAVAILABLE/);
  await save("status", supplier, { is_active: true });

  const items = [line(unit, "unit", 4, "3.1250"), line(weight, "weight", 350, "4.4321", true), line(liter, "liter", 250, "1.2345")];
  await assert.rejects(buy(id(21), supplier, "Inv-rollback", [items[0], line(liter, "weight", 1, "1")]), /PURCHASE_PRODUCT_UNAVAILABLE/);
  assert.equal(await scalar("select stock_quantity from public.products where id = $1", [unit]), 3);
  assert.equal(await scalar("select count(*)::int from public.purchases"), 0);
  await assert.rejects(buy(id(22), supplier, "Inv-ajena", [line(foreignProduct, "unit", 2, "1")]), /PURCHASE_PRODUCT_UNAVAILABLE/);
  await assert.rejects(buy(id(23), supplier, "Inv-duplicada", [items[0], items[0]]), /unique constraint/);
  await assert.rejects(buy(id(24), supplier, "Inv-precisión", [line(unit, "unit", 2, "1.00001")]), /INVALID_PURCHASE_ITEM/);
  await assert.rejects(buy(id(25), supplier, "Inv-vence", items, "credit", "2025-12-31"), /INVALID_PURCHASE/);
  const purchase = await buy(id(26), supplier, "Inv-100", items);
  assert.equal(await buy(id(26), supplier, "Inv-100", items), purchase);
  await assert.rejects(buy(id(27), supplier, " inv-100 ", items), /purchases_invoice_unique/);
  assert.equal(await scalar("select total from public.purchases where id=$1", [purchase]), "14.36");
  assert.equal(await scalar("select stock_quantity from public.products where id=$1", [unit]), 7);
  assert.equal(await scalar("select stock_quantity from public.products where id=$1", [weight]), 1350);
  assert.equal(await scalar("select stock_quantity from public.products where id=$1", [liter]), 2250);
  assert.equal(await scalar("select cost_price from public.products where id=$1", [weight]), "4.4321");
  assert.equal(await scalar("select sale_price from public.products where id=$1", [weight]), "5.5401");
  assert.equal(await scalar("select count(*)::int from public.inventory_adjustments"), 3);
  const account = await scalar("select id from public.payables where purchase_id=$1", [purchase]);
  await assert.rejects(pay(id(28), account, "15"), /INVALID_PAYABLE_PAYMENT/);
  await assert.rejects(pay(id(28), account, "1.001"), /INVALID_PAYABLE_PAYMENT/);
  await assert.rejects(pay(id(28), account, "4.36", foreignMethod), /SUPPLIER_PAYMENT_METHOD_UNAVAILABLE/);
  await pay(id(28), account, "4.36");
  await pay(id(28), account, "4.36");
  assert.equal(await scalar("select balance from public.payables where id=$1", [account]), "10.00");
  await pay(id(29), account, "10.00");
  assert.equal(await scalar("select balance from public.payables where id=$1", [account]), "0.00");
  await assert.rejects(pay(id(30), account, "0.01"), /INVALID_PAYABLE_PAYMENT/);
  await assert.rejects(rows("update public.payables set balance = 1 where id=$1", [account]), /permission denied/);

  await asUser(otherOwner);
  await assert.rejects(pay(id(31), account, "0.01", foreignMethod), /PAYABLE_UNAVAILABLE/);
  await asUser(seller);
  for (const table of fixtureTables) assert.equal(await scalar(`select count(*)::int from public.${table}`), 0);
  await assert.rejects(save("create", null, { name: "Vendedor" }), /SUPPLIERS_DISABLED/);
  await asUser(null);
  await rows("update public.businesses set enable_suppliers=false where id=$1", [business]);
  await asUser(owner);
  assert.equal(await scalar("select count(*)::int from public.purchases"), 0);
  await assert.rejects(pay(id(31), account, "0.01"), /SUPPLIERS_DISABLED/);
  assert.equal(await scalar("select supplier_id from public.products where id=$1", [unit]), supplier);
  await asUser(admin);
  assert.equal(await scalar("select count(*)::int from public.purchases"), 2);
  await assert.rejects(save("create", null, { name: "Administrador" }), /SUPPLIERS_DISABLED/);

  await asUser(null);
  await rows("update public.businesses set enable_suppliers=true where id=$1", [business]);
  const current = await exportBackup();
  assert.equal(current.data.suppliers.length, 1);
  assert.equal(current.data.payable_payments.length, 2);
  assert.equal(current.data.purchases[0].total, "14.36");
  const currentId = await registerBackup(current, "manual");
  const previousId = await registerBackup(previous, "manual");
  previous.schema = schemas.current;
  previous.data.businesses[0].enable_suppliers = false;
  previous.data.products.forEach((product) => { product.supplier_id = null; });
  fixtureTables.forEach((table) => { previous.data[table] = []; });

  let lock = await scalar("select public.begin_backup_restore($1,$2)", [admin, business]);
  let safety = await registerBackup(lock.snapshot, "safety", lock.token);
  const inconsistent = structuredClone(current);
  inconsistent.data.payables[0].balance = "1.00";
  await assert.rejects(restore(lock.token, currentId, safety, inconsistent), /INVALID_BACKUP_RELATIONS/);
  const crossTenant = structuredClone(current);
  crossTenant.data.suppliers[0].id = foreignSupplier;
  await assert.rejects(restore(lock.token, currentId, safety, crossTenant), /CROSS_BUSINESS_BACKUP/);
  await restore(lock.token, previousId, safety, previous);
  await rows("select public.finish_backup_restore($1,$2)", [admin, lock.token]);
  assert.equal(await scalar("select enable_suppliers from public.businesses where id=$1", [business]), false);
  assert.equal(await scalar("select count(*)::int from public.purchases where business_id=$1", [business]), 0);
  assert.equal(await scalar("select count(*)::int from public.purchases where business_id=$1", [other]), 1);

  lock = await scalar("select public.begin_backup_restore($1,$2)", [admin, business]);
  safety = await registerBackup(lock.snapshot, "safety", lock.token);
  await restore(lock.token, currentId, safety, current);
  await rows("select public.finish_backup_restore($1,$2)", [admin, lock.token]);
  const restored = await exportBackup();
  for (const table of fixtureTables) assert.deepEqual(restored.data[table], current.data[table]);
  assert.equal(await scalar("select count(*)::int from public.sales"), 0);
  console.log("Proveedores: alta y baja, permisos, compras, inventario, abonos idempotentes y respaldos anterior y actual verificados.");
} catch (error) {
  console.error(error.message, error.detail ?? "", error.where ?? "");
  process.exitCode = 1;
} finally {
  await db.close();
}
