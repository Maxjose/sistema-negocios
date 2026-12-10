import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const rows = async (sql, parameters = []) => (await db.query(sql, parameters)).rows;
const scalar = async (sql, parameters = []) => Object.values((await rows(sql, parameters))[0])[0];
const id = (number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;

const [
  business,
  otherBusiness,
  owner,
  otherOwner,
  seller,
  admin,
  coffee,
  pack,
  cheese,
  juice,
  cashUsd,
  cashVes,
  pagoMovil,
] = Array.from({ length: 13 }, (_, index) => id(index + 1));

async function asUser(user) {
  await db.exec("reset role");
  await rows("select set_config('request.jwt.claim.sub', $1, false)", [user ?? ""]);
  if (user) await db.exec("set role authenticated");
}

const exportBackup = () => scalar("select public.export_business_backup($1, $2)", [admin, business]);
let nextBackup = 200;
async function registerBackup(snapshot, kind, token = null) {
  const backupId = id(nextBackup++);
  await rows(
    `insert into public.business_backups
      (id, business_id, scope, kind, status, label, storage_path, schema_fingerprint, captured_at, created_by, restore_token)
      values ($1, $2, 'business', $3, 'ready', 'QA', ($1::uuid)::text, $4, $5, $6, $7)`,
    [backupId, business, kind, snapshot.schema, snapshot.captured_at, admin, token],
  );
  return backupId;
}

const restore = (token, backup, safety, snapshot) =>
  rows("select public.restore_business_backup($1, $2, $3, $4, $5::jsonb)", [
    admin,
    token,
    backup,
    safety,
    JSON.stringify(snapshot),
  ]);

try {
  await db.exec(`
    create role authenticated;
    create role anon;
    create role service_role bypassrls;
    create schema auth;
    create schema storage;
    create table auth.users(id uuid primary key);
    create table auth.sessions(id uuid primary key, user_id uuid);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(id uuid primary key, bucket_id text, name text);
    create function storage.foldername(text) returns text[] language sql immutable as $$
      select string_to_array($1, '/')
    $$;
    grant usage on schema auth to authenticated;
  `);

  const migrations = (await readdir("supabase/migrations")).filter((file) => file.endsWith(".sql")).sort();
  const targetMigration = migrations.find((file) => file.endsWith("_cash_change_multicurrency.sql"));
  assert.ok(targetMigration, "Missing cash_change_multicurrency migration");

  const apply = async (file) =>
    db.exec((await readFile(`supabase/migrations/${file}`, "utf8")).replace("create extension if not exists pgcrypto;", ""));

  for (const file of migrations.slice(0, migrations.indexOf(targetMigration))) {
    await apply(file);
  }
  await db.exec(
    "grant select, insert, update, delete on all tables in schema public to authenticated; grant usage on all sequences in schema public to authenticated;",
  );

  await rows("insert into auth.users(id) values ($1),($2),($3),($4)", [owner, otherOwner, seller, admin]);
  await rows(
    `insert into public.businesses(id, name, plan_tier, plan_expires_at, use_stock, allow_discounts, enable_multicurrency)
     values ($1, 'Tienda Principal', 'unlimited', null, true, true, true),
            ($2, 'Otra Tienda', 'unlimited', null, false, false, false)`,
    [business, otherBusiness],
  );
  await rows(
    `insert into public.profiles(id, business_id, full_name, role, must_change_password, can_discount)
     values ($1, $2, 'Propietario', 'owner', false, true),
            ($3, $4, 'Otro', 'owner', false, false),
            ($5, $2, 'Vendedor', 'seller', false, true),
            ($6, null, 'Admin', 'super_admin', false, false)`,
    [owner, business, otherOwner, otherBusiness, seller, admin],
  );
  await rows(
    `update public.business_currencies
     set is_enabled = true, rate_mode = 'manual', manual_rate = 45.20, rounding_increment = 1
     where business_id = $1 and currency_code = 'VES'`,
    [business],
  );
  await rows(
    `insert into public.products(id, business_id, name, sale_unit, pricing_mode, cost_price, sale_price, stock_quantity)
     values ($1, $2, 'Café', 'unit', 'fixed', 5, 10, 100),
            ($3, $2, 'Queso', 'weight', 'fixed', 6, 10, 5000),
            ($4, $2, 'Jugo', 'liter', 'fixed', 1, '2.3456', 5000)`,
    [coffee, business, cheese, juice],
  );
  await rows(
    `insert into public.product_presentations(id, product_id, business_id, name, units_per_presentation, sale_price, barcode)
     values ($1, $2, $3, 'Caja', 10, 90, 'CAJA-10')`,
    [pack, coffee, business],
  );
  await rows(
    `insert into public.payment_methods(id, business_id, name, is_cash)
     values ($1, $2, 'Efectivo USD', true),
            ($3, $2, 'Pago Móvil', false)`,
    [cashUsd, business, pagoMovil],
  );

  // Create a pre-migration USD cash sale so backup upgrade & backfill are both exercised.
  await asUser(owner);
  const preSale = await scalar(
    `select public.confirm_pos_sale($1::jsonb, $2::jsonb, null, null, 0, null, 'USD', $3::jsonb)`,
    [
      JSON.stringify([{ product_id: coffee, quantity: 1, sale_unit: "unit", unit_price: 10 }]),
      JSON.stringify([{ payment_method_id: cashUsd, amount: 10, cash_received: 20 }]),
      JSON.stringify([{ currency: "VES", rate: 45.2, increment: 1 }]),
    ],
  );
  await asUser(null);
  const preBackup = await exportBackup();

  // Apply the new migration.
  await apply(targetMigration);
  for (const file of migrations.slice(migrations.indexOf(targetMigration) + 1)) {
    await apply(file);
  }

  // Verify backfill on pre-existing USD cash payment and backup fingerprint tracking.
  assert.equal(Number(await scalar("select cash_due from public.sale_payments where sale_id = $1", [preSale])), 10);
  const schemas = await scalar("select public.backup_team_schema_versions()");
  assert.equal(schemas.cashCurrencyPrevious, preBackup.schema);
  assert.notEqual(schemas.current, preBackup.schema);

  // Constraint: non-cash methods cannot have cash_currency.
  await assert.rejects(
    rows("update public.payment_methods set cash_currency = 'VES' where id = $1", [pagoMovil]),
    /payment_methods_cash_currency_requires_cash/,
  );

  await rows(
    `insert into public.payment_methods(id, business_id, name, is_cash, cash_currency)
     values ($1, $2, 'Efectivo Bs', true, 'VES')`,
    [cashVes, business],
  );

  // 1) Single payment 100% Efectivo Bs with presentations + weight + liter + discount (exact item_ceil match).
  // Lines at rate 45.20, increment 1:
  // - 1 Caja (90.00 * 45.20 = 4068 -> 4068)
  // - 350g Queso (subtotal 3.50 * 45.20 = 158.2 -> ceil 159)
  // - 500ml Jugo (subtotal 1.17 * 45.20 = 52.884 -> ceil 53)
  // - Discount 0.67 (0.67 * 45.20 = 30.284 -> ceil 31)
  // Total USD = 90 + 3.50 + 1.17 - 0.67 = 94.00
  // Total VES (item_ceil) = 4068 + 159 + 53 - 31 = 4249.00
  const complexItems = JSON.stringify([
    { product_id: coffee, presentation_id: pack, units_per_presentation: 10, quantity: 1, sale_unit: "unit", unit_price: 90 },
    { product_id: cheese, quantity: 350, sale_unit: "weight", unit_price: 10 },
    { product_id: juice, quantity: 500, sale_unit: "liter", unit_price: "2.3456" },
  ]);
  const expectedRates = JSON.stringify([{ currency: "VES", rate: 45.2, increment: 1 }]);

  await asUser(owner);
  // Shortfall in Bs must fail cleanly.
  await assert.rejects(
    scalar(`select public.confirm_pos_sale($1::jsonb, $2::jsonb, null, null, 0.67, null, 'USD', $3::jsonb)`, [
      complexItems,
      JSON.stringify([{ payment_method_id: cashVes, amount: 94, cash_received: 4248, cash_currency: "VES" }]),
      expectedRates,
    ]),
    /INVALID_CASH_PAYMENT/,
  );

  // Stale rate must raise SALE_RATE_CHANGED before cash validation.
  await assert.rejects(
    scalar(`select public.confirm_pos_sale($1::jsonb, $2::jsonb, null, null, 0.67, null, 'USD', $3::jsonb)`, [
      complexItems,
      JSON.stringify([{ payment_method_id: cashVes, amount: 94, cash_received: 4200, cash_currency: "VES" }]),
      JSON.stringify([{ currency: "VES", rate: 40, increment: 1 }]),
    ]),
    /SALE_RATE_CHANGED/,
  );

  // Concurrent method currency mismatch must fail cleanly.
  await assert.rejects(
    scalar(`select public.confirm_pos_sale($1::jsonb, $2::jsonb, null, null, 0.67, null, 'USD', $3::jsonb)`, [
      complexItems,
      JSON.stringify([{ payment_method_id: cashUsd, amount: 94, cash_received: 5000, cash_currency: "VES" }]),
      expectedRates,
    ]),
    /INVALID_CASH_PAYMENT/,
  );

  const vesSale = await scalar(
    `select public.confirm_pos_sale($1::jsonb, $2::jsonb, null, null, 0.67, 'Cobro en Bs', 'USD', $3::jsonb)`,
    [
      complexItems,
      JSON.stringify([{ payment_method_id: cashVes, amount: 94, cash_received: 4300, cash_currency: "VES" }]),
      expectedRates,
    ],
  );
  const vesPayment = (
    await rows(
      "select amount::text, cash_due::text, cash_received::text, change_given::text, cash_currency from public.sale_payments where sale_id = $1",
      [vesSale],
    )
  )[0];
  assert.deepEqual(vesPayment, {
    amount: "94.00",
    cash_due: "4249.00",
    cash_received: "4300.00",
    change_given: "51.00",
    cash_currency: "VES",
  });

  // 2) Combined payment by seller: Efectivo USD ($6) + Efectivo Bs ($4 -> ceil(4 * 45.20) = Bs 181).
  await asUser(seller);
  const sellerPos = await scalar("select public.seller_pos_data()");
  assert.equal(sellerPos.methods.find((m) => m.id === cashVes).cash_currency, "VES");

  const mixedSale = await scalar(
    `select public.confirm_pos_sale($1::jsonb, $2::jsonb, null, null, 0, null, 'USD', $3::jsonb)`,
    [
      JSON.stringify([{ product_id: coffee, quantity: 1, sale_unit: "unit", unit_price: 10 }]),
      JSON.stringify([
        { payment_method_id: cashUsd, amount: 6, cash_received: 6 },
        { payment_method_id: cashVes, amount: 4, cash_received: 200, cash_currency: "VES" },
      ]),
      expectedRates,
    ],
  );
  const sellerSaleDetail = (await scalar("select public.seller_sales(null, null, $1)", [mixedSale]))[0];
  assert.deepEqual(
    sellerSaleDetail.sale_payments.map((p) => ({
      method: p.payment_method_name,
      amount: Number(p.amount),
      due: Number(p.cash_due),
      received: Number(p.cash_received),
      change: Number(p.change_given),
      currency: p.cash_currency,
    })),
    [
      { method: "Efectivo USD", amount: 6, due: 6, received: 6, change: 0, currency: "USD" },
      { method: "Efectivo Bs", amount: 4, due: 181, received: 200, change: 19, currency: "VES" },
    ],
  );

  // 3) Disabled multicurrency blocks Efectivo Bs with CASH_CURRENCY_UNAVAILABLE.
  await asUser(null);
  await rows("update public.businesses set enable_multicurrency = false where id = $1", [business]);
  await asUser(owner);
  await assert.rejects(
    scalar(`select public.confirm_pos_sale($1::jsonb, $2::jsonb, null, null, 0, null, 'USD', '[]'::jsonb)`, [
      JSON.stringify([{ product_id: coffee, quantity: 1, sale_unit: "unit", unit_price: 10 }]),
      JSON.stringify([{ payment_method_id: cashVes, amount: 10, cash_received: 500, cash_currency: "VES" }]),
    ]),
    /CASH_CURRENCY_UNAVAILABLE/,
  );
  await asUser(null);
  await rows("update public.businesses set enable_multicurrency = true where id = $1", [business]);

  // 4) Backup export & restore of both pre-migration v1.6.0 backup and current v1.7.0 backup.
  const currentBackup = await exportBackup();
  const currentId = await registerBackup(currentBackup, "manual");
  const preId = await registerBackup(preBackup, "manual");

  // Simulate upgradeTeamSnapshot on preBackup.
  const upgradedPre = structuredClone(preBackup);
  upgradedPre.schema = schemas.current;
  for (const method of upgradedPre.data.payment_methods) method.cash_currency = null;
  for (const payment of upgradedPre.data.sale_payments) {
    payment.cash_due = payment.cash_received != null ? payment.amount : null;
  }

  let lock = await scalar("select public.begin_backup_restore($1, $2)", [admin, business]);
  let safety = await registerBackup(lock.snapshot, "safety", lock.token);
  await restore(lock.token, preId, safety, upgradedPre);
  await rows("select public.finish_backup_restore($1, $2)", [admin, lock.token]);
  assert.equal(await scalar("select count(*)::int from public.sales where business_id = $1", [business]), 1);
  assert.equal(Number(await scalar("select cash_due from public.sale_payments where sale_id = $1", [preSale])), 10);

  lock = await scalar("select public.begin_backup_restore($1, $2)", [admin, business]);
  safety = await registerBackup(lock.snapshot, "safety", lock.token);
  await restore(lock.token, currentId, safety, currentBackup);
  await rows("select public.finish_backup_restore($1, $2)", [admin, lock.token]);
  assert.equal(await scalar("select count(*)::int from public.sales where business_id = $1", [business]), 3);
  assert.equal(await scalar("select cash_due::text from public.sale_payments where sale_id = $1", [vesSale]), "4249.00");

  console.log("Efectivo y vuelto en bolívares: SQL, presentaciones/peso/litros, pagos combinados, vendedores y respaldos verificados.");
} catch (error) {
  console.error(error.message, error.detail ?? "", error.where ?? "");
  process.exitCode = 1;
} finally {
  await db.close();
}
