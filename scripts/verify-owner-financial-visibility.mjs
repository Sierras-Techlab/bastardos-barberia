// Usage: node scripts/verify-owner-financial-visibility.mjs <local PGlite package directory>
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
const db = new PGlite({ database: "template1", extensions: { pgcrypto, unaccent } });
const directory = new URL("../supabase/queries/", import.meta.url);
const migration = "049_owner_financial_visibility.sql";
const apply = async (file) => db.exec(await readFile(new URL(file, directory), "utf8"));
const row = async (sql, params = []) => (await db.query(sql, params)).rows[0];

try {
  await db.exec("create role anon; create role authenticated; create role service_role;");
  for (const file of (await readdir(directory)).filter((name) => /^\d{3}_.*\.sql$/.test(name)).sort()) {
    if (file === migration) break;
    await apply(file);
  }

  const fixtureHash = "$argon2id$v=19$m=19456,t=2,p=1$YXVkaXQ$YXVkaXQ";
  const user = async (roleId, name) => (await row(`insert into public.users
    (first_name, last_name, username, password_hash, role_id, service_commission_rate, product_commission_rate)
    values ('Test', $1, 'test.' || lower($1), $2, $3, 40, 10) returning id`, [name, fixtureHash, roleId])).id;
  const owner = await user(1, "Owner");
  const admin = await user(2, "Admin");
  const employee = await user(3, "Employee");
  const { id: cash } = await row("select id from public.payment_methods where name = 'Efectivo'");
  const { id: category } = await row("select id from public.product_categories where name = 'Fragancias'");
  const { id: product } = await row("select public.create_product('Perfume', $1, 4000, 20, $2) as id", [category, owner]);
  const sale = async (actor, responsible) => (await row(`select public.create_income_with_customer_name(
    $1, $2, $3, null, null, $4::jsonb, $5::jsonb, false, null, '{}'::jsonb, null
  ) as id`, [actor, responsible, randomUUID(), JSON.stringify([{ productId: product, quantity: 1, grantFullCommission: false }]),
    JSON.stringify([{ paymentMethodId: cash, amount: 4000 }])])).id;
  const adminIncome = await sale(admin, admin);
  const employeeIncome = await sale(admin, employee);
  const detail = async (actor, income) => (await row("select public.get_income_detail($1, true, $2) as data", [actor, income])).data;
  assert.equal((await detail(admin, employeeIncome)).commission.barbershopNet, 3600);

  // Existing installations may retain formatting different from the clean install.
  // The migration must replace the RPC safely even when its final argument has trailing whitespace.
  const { definition } = await row("select pg_get_functiondef('public.get_fixed_customer_month(uuid,boolean,uuid,text)'::regprocedure) as definition");
  const formatted = definition.replace("    actor_role\n  );", "    actor_role \n  );");
  assert.notEqual(formatted, definition);
  await db.exec(formatted);
  const { pay_definition: payDefinition } = await row("select pg_get_functiondef('public.pay_fixed_customer_month(uuid,uuid,uuid,text,jsonb)'::regprocedure) as pay_definition");
  await db.exec(payDefinition.replaceAll("\n", "\r\n"));

  await apply(migration);
  await apply(migration);
  assert.equal(await detail(admin, employeeIncome), null);
  assert.equal((await detail(owner, employeeIncome)).commission.barbershopNet, 3600);
  const own = await detail(admin, adminIncome);
  assert.equal(own.employeeCommission, 400);
  assert.equal("total" in own || "commission" in own || "payments" in own, false);
  const { data: list } = await row("select public.list_incomes($1, true, $2, null, null, null, null, null, null, 1, 10) as data", [admin, employee]);
  assert.deepEqual(list.items.map(({ id }) => id), [adminIncome]);
  assert.deepEqual(list.metrics, { count: 1, employeeCommissionTotal: 400 });
  assert.equal((await row("select public.void_income($1, $2) as id", [employeeIncome, admin])).id, null);
  assert.equal((await row("select public.void_income($1, $2) as id", [adminIncome, admin])).id, adminIncome);
  assert.equal((await detail(admin, adminIncome)).status, "voided");

  const client = async (name, responsible) => {
    const { id } = await row(`insert into public.customers (first_name, last_name, created_by, updated_by)
      values ('Cliente', $1, $2, $2) returning id`, [name, owner]);
    await db.query(`insert into public.customer_fixed_schedules
      (customer_id, weekday, local_time, effective_from, created_by, updated_by, responsible_user_id, monthly_price)
      values ($1, 2, '10:00', current_date - 1, $2, $2, $3, 15000)`, [id, owner, responsible]);
    return id;
  };
  const adminClient = await client("Admin", admin);
  const employeeClient = await client("Employee", employee);
  const { period } = await row("select to_char(now() at time zone 'America/Argentina/Buenos_Aires', 'YYYY-MM') as period");
  const months = async (actor) => (await row("select public.list_fixed_customer_months($1, true, nullif($2,''), null) as data", [actor, period])).data;
  assert.deepEqual((await months(admin)).map(({ customer }) => customer.id), [adminClient]);
  assert.equal((await months(admin))[0].viewer, "employee");
  assert.equal((await months(owner)).length, 2);
  const month = async (actor, customer) => (await row("select public.get_fixed_customer_month($1, true, $2, $3) as data", [actor, customer, period])).data;
  assert.equal(await month(admin, employeeClient), null);
  assert.equal("monthlyPrice" in await month(admin, adminClient), false);
  assert.equal((await month(owner, adminClient)).monthlyPrice, 15000);
  const pay = (customer) => row("select public.pay_fixed_customer_month($1, $2, $3, $4, $5::jsonb) as data", [admin, randomUUID(), customer, period,
    JSON.stringify([{ paymentMethodId: cash, basisPoints: 10000 }])]);
  await assert.rejects(pay(employeeClient), /FIXED_MONTH_RESPONSIBLE_REQUIRED/);
  const { data: paid } = await pay(adminClient);
  assert.equal(paid.employeeEarning, 6000);
  assert.equal("monthlyPrice" in paid, false);
  assert.equal((await month(admin, adminClient)).employeeEarning, 6000);
  assert.equal((await month(owner, adminClient)).monthlyPrice, 15000);
  await row("select public.pay_fixed_customer_month($1, $2, $3, $4, $5::jsonb) as data",
    [owner, randomUUID(), employeeClient, period, JSON.stringify([{ paymentMethodId: cash, basisPoints: 10000 }])]);
  await db.query("update public.customer_fixed_schedules set responsible_user_id = $1 where customer_id = $2", [admin, employeeClient]);
  const reassigned = await month(admin, employeeClient);
  assert.equal(reassigned.employeeEarning, 0);
  assert.equal(reassigned.incomeId, null);
  assert.equal("monthlyPrice" in reassigned, false);
  assert.equal(await month(employee, employeeClient), null);
  assert.equal((await month(owner, employeeClient)).monthlyPrice, 15000);

  await assert.rejects(db.query(`select public.update_user_profile($1, $2, false, null,
    false, null, true, 1::smallint, false, null, false, null, false, null)`, [admin, admin]), /OWNER_REQUIRED/);
  await assert.rejects(db.query(`select public.update_user_profile($1, $2, false, null,
    false, null, true, 3::smallint, false, null, false, null, false, null)`, [admin, admin]), /OWNER_REQUIRED/);
  await assert.rejects(db.query("select public.soft_delete_user($1, $2, now())", [owner, admin]), /OWNER_REQUIRED/);
  console.log("Verified personal income scopes, subscription privacy and owner account protection after migrations 001–049.");
} finally {
  await db.close();
}
