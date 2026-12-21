// Usage: node scripts/verify-product-category-commissions.mjs <local PGlite package directory>
// Runs the real migrations and writer in memory without reading .env.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const packageDirectory = process.argv[2];
if (!packageDirectory) throw new Error("Pass a local @electric-sql/pglite package directory.");
const importLocal = (file) => import(pathToFileURL(resolve(packageDirectory, "dist", file)).href);
const [{ PGlite }, { pgcrypto }, { unaccent }] = await Promise.all([
  importLocal("index.js"), importLocal("contrib/pgcrypto.js"), importLocal("contrib/unaccent.js"),
]);
// A database name other than postgres exercises the migrations' disposable-database path.
const db = new PGlite({ database: "template1", extensions: { pgcrypto, unaccent } });
const directory = new URL("../supabase/queries/", import.meta.url);
const migration = "048_product_category_commissions.sql";
const apply = async (file) => db.exec(await readFile(new URL(file, directory), "utf8"));
const row = async (sql, params = []) => (await db.query(sql, params)).rows[0];

try {
  await db.exec("create role anon; create role authenticated; create role service_role;");
  for (const file of (await readdir(directory)).filter((name) => /^\d{3}_.*\.sql$/.test(name)).sort()) {
    if (file === migration) break;
    await apply(file);
  }

  const fixtureHash = "$argon2id$v=19$m=19456,t=2,p=1$YXVkaXQ$YXVkaXQ";
  const { id: manager } = await row(`
    insert into public.users (first_name, last_name, username, password_hash, role_id)
    values ('Test', 'Owner', 'test.owner', $1, 1) returning id
  `, [fixtureHash]);
  const { id: employee } = await row(`
    insert into public.users (first_name, last_name, username, password_hash, role_id,
      created_by, service_commission_rate, product_commission_rate)
    values ('Test', 'Employee', 'test.employee', $1, 3, $2, 50, 10) returning id
  `, [fixtureHash, manager]);
  const { id: styling } = await row("select id from public.product_categories where name = 'Peinado y styling'");
  const { id: fragrances } = await row("select id from public.product_categories where name = 'Fragancias'");
  const { id: cash } = await row("select id from public.payment_methods where name = 'Efectivo'");
  const { id: pomade } = await row("select public.create_product('Pomada', $1, 1005, 20, $2) as id", [styling, manager]);
  const { id: perfume } = await row("select public.create_product('Perfume', $1, 4000, 20, $2) as id", [fragrances, manager]);

  const sale = async ({ request = randomUUID(), actor = manager, grant = false, discount = false } = {}) => {
    const products = [
      { productId: pomade, quantity: 2, grantFullCommission: false },
      { productId: perfume, quantity: 1, grantFullCommission: grant },
    ];
    const overrides = discount ? { [perfume]: { chargedUnitPrice: 3750, reason: "Test discount" } } : {};
    const payments = [{ paymentMethodId: cash, amount: discount ? 5760 : 6010 }];
    return (await row(`select public.create_income_with_customer_name(
      $1, $2, $3, null, null, $4::jsonb, $5::jsonb, false, null, $6::jsonb, 'Cliente de prueba'
    ) as id`, [actor, employee, request, JSON.stringify(products), JSON.stringify(payments), JSON.stringify(overrides)])).id;
  };
  const total = (id) => row(`select total, product_commission_amount, commission_total, barbershop_net
    from public.incomes where id = $1`, [id]);
  const legacy = await sale();
  const legacyTotals = { total: 6010, product_commission_amount: 601, commission_total: 601, barbershop_net: 5409 };
  assert.deepEqual(await total(legacy), legacyTotals);

  await apply(migration);
  assert.deepEqual(await row("select bool_and(commission_enabled) as enabled from public.product_categories"), { enabled: true });
  await db.query("update public.product_categories set commission_enabled = false where id = $1", [fragrances]);
  await apply(migration);

  const request = randomUUID();
  const mixed = await sale({ request, grant: true, discount: true });
  const mixedTotals = { total: 5760, product_commission_amount: 201, commission_total: 201, barbershop_net: 5559 };
  assert.deepEqual(await total(mixed), mixedTotals);
  assert.deepEqual((await db.query(`
    select name_snapshot, commission_rate, commission_amount, full_commission, full_commission_authorized_by
    from public.income_items where income_id = $1 order by name_snapshot
  `, [mixed])).rows, [
    { name_snapshot: "Perfume", commission_rate: 0, commission_amount: 0, full_commission: false, full_commission_authorized_by: null },
    { name_snapshot: "Pomada", commission_rate: 10, commission_amount: 201, full_commission: false, full_commission_authorized_by: null },
  ]);

  await db.query("select public.start_work_session($1)", [employee]);
  assert.deepEqual(await total(await sale({ actor: employee })), {
    total: 6010, product_commission_amount: 201, commission_total: 201, barbershop_net: 5809,
  });
  await db.query("update public.product_categories set commission_enabled = true where id = $1", [fragrances]);
  assert.equal(await sale({ request, grant: true, discount: true }), mixed);
  assert.deepEqual(await total(mixed), mixedTotals);
  assert.deepEqual(await total(legacy), legacyTotals);
  assert.deepEqual(await total(await sale()), legacyTotals);
  assert.deepEqual(await total(await sale({ grant: true })), {
    total: 6010, product_commission_amount: 4201, commission_total: 4201, barbershop_net: 1809,
  });

  await db.query(`select public.update_employee_commercial_agreement($1, $2,
    '{"serviceCommissionEnabled":true,"productCommissionEnabled":false,"chairRentalEnabled":false}'::jsonb)`, [manager, employee]);
  assert.deepEqual(await total(await sale({ grant: true })), {
    total: 6010, product_commission_amount: 0, commission_total: 0, barbershop_net: 6010,
  });

  const { id: unused } = await row("insert into public.product_categories (name, normalized_name) values ('Sin productos', '') returning id");
  await assert.rejects(db.query("select public.deactivate_product_category($1, $2, false)", [employee, unused]), /MANAGER_REQUIRED/);
  await assert.rejects(db.query("select public.deactivate_product_category($1, $2, false)", [manager, styling]), /PRODUCT_CATEGORY_IN_USE/);
  assert.deepEqual(await row("select is_active, commission_enabled from public.product_categories where id = $1", [styling]), {
    is_active: true, commission_enabled: true,
  });
  await db.query("select public.deactivate_product_category($1, $2, false)", [manager, unused]);
  assert.deepEqual(await row("select is_active, commission_enabled from public.product_categories where id = $1", [unused]), {
    is_active: false, commission_enabled: false,
  });
  console.log("Verified migrations 001–048, mixed sales, snapshots, idempotent retries, employee agreements and category updates.");
} finally {
  await db.close();
}
