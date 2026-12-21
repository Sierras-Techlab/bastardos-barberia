# Product: Bastardos Barberia Admin

Last updated: 2026-11-14

## Vision

Provide Bastardos Barberia with a simple, reliable internal system that lets owners, administrators and employees operate the business without requiring technical knowledge. The interface should minimize choices, use explicit language and prevent dangerous mistakes at both the UI and server layers.

## Users and permissions

- Owner: full access. At least one active owner must always exist.
- Owner commission rates are manager-configurable; future owner-attributed sales snapshot the configured rate and separate the owner's earning from barbershop net.
- Admin: manages operational tasks and sees personal sales commissions. Caja, Gastos, Reportes and rental financials are available to the owner.
- Employee: authenticated operational access; granular restrictions will be defined with future modules.
- Accounts are created only by owner/admin. There is no self-registration or password recovery flow today.

## Product modules

| Module | State | Current result / objective |
| --- | --- | --- |
| Authentication | Implemented | Local username/password login, lockout, opaque DB sessions, logout and current user. |
| User administration API | Installed in test | Create, list, inspect, update, activate/deactivate, reset passwords and logically delete, including configurable owner commissions and the canonical profile RPC. |
| Dashboard UI | Redesign implemented locally | Inicio puts the primary daily amount and circular shortcuts above the seven-day chart and weekly agenda. On phones the panels stack and a bottom bar links to the operation modules. Managers see team collections and employees see their own income and assigned visits. |
| Comisiones y pagos combinados | Implemented | Role-aware responsible employee, exact integer-ARS split payments for every role, automatic final-method remainder, independently rounded item snapshots, owner-safe previews, audited 100% service/product-line exceptions, service charged-price adjustments with reason for employees and managers, manager-only product price adjustments and employee-sanitized history projections. |
| Historial de ingresos por rol | Installed in test | Responsible-employee scoping/filtering across all historical users, metrics, payments, commissions, registrant audit and full detail. The responsive `/incomes` UI uses mobile movement cards, a condensed tablet table, manager-only employee filters and role-safe summaries. |
| Income entry UI | Implemented | Real authenticated sale submission with active catalogs, integer-ARS payment entry for every role, automatic single-method and final-method allocation, server-authoritative totals, idempotency and inline customer creation. |
| Income history UI | Implemented | Role-scoped server filtering, monthly pagination, filtered metrics, read-only detail and manager-only voiding. Initial and interactive loads have bounded deadlines; failed filters restore the last consistent result and expose an exact-query retry. |
| User administration UI | Implemented | Manager-only responsive workspace for search, filters, pagination, visible service/product commission rates and the complete supported user lifecycle. |
| Sales and cash | Implemented | Persistent sales feed a manager-only Caja workspace with automatic opening/closing, an opening balance editable before or during sales, and physical-count confirmation after automatic close. New opening-balance entry starts blank and requires an explicit amount; editing preserves the saved value. Historical snapshots remain immutable, `Efectivo` is protected by `system_code='cash'`, and expenses remain separate. |
| Presentismo | Installed in test | Employee-only persistent clock, responsive role-scoped history and optimistic manager correction UI are backed by migration `019`, authenticated API and a no-store browser client with strict role-specific response parsing. On mobile, the clock control can be minimized into a persisted draggable edge bubble. Employee sales require an open session; manager-to-employee sales link an open session or record an outside-session audit flag. |
| Products | Category commissions implemented locally | Persistent role-aware catalog, manager CRUD and lifecycle operations, atomic audited inventory movements and manager category administration. Managers can enable or disable commissions by product category. Permanent deletion remains limited to categories that were never assigned to a product. Inactive items show `No disponible` regardless of retained stock. |
| Payment methods | Installed in test | Audited dynamic catalog and allocations, manager create/rename/deactivate/reactivate UI, historical filters/dashboard totals and permanent deletion restricted to unused methods. |
| Services | Implemented | Persistent role-aware catalog, manager mutations, active-only employee reads and logical deletion preserving sales history. |
| Customers | Installed in test | Persistent directory with optional unique phone, optional weekly schedule with responsible professional and monthly price, sale-only financial visit detail, audited employee-scoped attendance and query-derived last visit. Migration `042` passed test database audit and acceptance. |
| Fixed-customer monthly payments | Installed in test | Manager-controlled monthly price and professional assignment, role-aware collection, atomic subscription income with append-only attempts, employee-safe projections, void-reopens-month behaviour and dashboard/Caja integration without affecting customer visits. |
| Expenses | Installed in test | Manager-only monthly operating view with authoritative income/net/result summary, filtered expense ledger, audited create/edit/void flows, optional administrative payment method and recoverable category lifecycle. Expenses do not alter Caja in MVP. |
| Reports | Installed in test | Manager-only visual monthly reporting with financial comparison, projection, daily evolution, compositions, service/product highlights and team production. Team rows combine responsible-user sales, commissions, net, ticket, attendance productivity and outside-session sales. Migration `039` preserves the authoritative income, expense and Caja contracts. |

## Current product objective

Managers can choose «¿Tiene comisión?» when creating or editing a product category. On new sales, eligible product lines use the responsible user's configured product commission and agreement. Ineligible lines generate zero commission. Categories default to «Sí» and historical sales keep their recorded amounts. Migration `048_product_category_commissions.sql` is required before deployment.

Administrators see their own commission history and use the same financial projection as employees. They can still register sales for the team and manage attendance. Team attendance shows schedules and activity counts. Administrators can read configured commission percentages in Usuarios. Other users' earned commissions, business-wide financial reports and rental amounts are reserved for the owner. Migration `049_owner_financial_visibility.sql` is required before deploying this access policy.

The current increment extends the sale flow and Ingresos history: operators can explicitly save a one-part customer name on a sale without creating or matching a customer record, and all sale-entry roles can search that name in history. Registered customers and sales without a customer retain their existing behavior. Migration `047_income_free_customer_name.sql` depends on `046_income_composition.sql`; remote installation of `046` is not confirmed, and neither migration is applied as part of this local change.

The `dev` baseline has Reports `039`, production hardening `040`, responsive hardening and the application work for `041` and `042` integrated. Migrations `041` through `043` are installed in the configured test database. The incremental `043` repair lets a balance-only Caja day close automatically on upgraded schemas. The rollback-only database acceptance, read-only audit and complete `001`-`043` disposable clean-install gate passed in test. Repeatable direct-PostgreSQL, authenticated-HTTP and multi-connection acceptance verify RLS/grants, canonical RPCs, authentication/session lifecycle, administrative catalogs, inventory, customers/schedules, presentismo, role-aware incomes, overrides, commissions, fixed monthly payments, live and closed Caja projections, expenses, reports and critical stock/session/idempotency races. The income ledger prevents stale metrics from being presented under a failed filter and provides bounded loading with retry. Production remains gated on its own schema preflight, backup or restore point and deployment window.

The operational-control roadmap comprises `019` employee work sessions, `020` price overrides/configurable owner commission/employee-safe projections, `021` professional-owned fixed customers with atomic monthly payments, historical `022` manual Caja lifecycle and `023` derived customer last visit. These blocks and `041` through `043` are installed in the configured test database; `041` supersedes the manual controls and `043` converges the legacy Caja check. Customer visit totals continue to count only active normal sales; subscription incomes affect Caja and dashboards without inflating visit history.

Caja opens and closes automatically. Managers may load or correct today's opening balance before or during sales, but cannot open or close the register manually. An automatic close remains pending until a manager confirms the physical count; reconciliation never recomputes closed financial snapshots. Historical manual lifecycle records remain readable.

When the current Buenos Aires Caja is closed, the income history, dashboard quick actions and Caja workspace no longer offer income creation, and direct navigation to `/incomes/new` redirects back to the ledger. The database still rejects any stale form submission that races with closure.

The payment-method catalog validates trimmed names, manager-only lifecycle operations and last-active protection. Authenticated Route Handlers expose active and inactive historical methods and safely return a 404 for unknown IDs. `PATCH` handles rename, deactivation and reactivation; `DELETE` permanently removes only unused methods. Referenced methods return a stable conflict and remain available for logical deactivation, preserving immutable sale history. The manager UI shows active methods by default and keeps inactive methods in a separate recoverable view. Sales submit one or more distinct UUID allocations, manager filters include historical methods and dashboard totals are dynamic. The latest migration `016` is required to enforce this contract.

The customer directory persists optional normalized phones and optional emails. A supplied phone remains unique among active customers; multiple customers may have no phone and exact names may repeat. All authenticated roles can create/edit, only managers can logically delete, and associated active sales increment visits atomically.

The service catalog and sale form now share persistent active services. Manager mutations are audited and deletion is logical, so historical sale snapshots and foreign-key references remain intact.

Customers use their internal UUID as persistent identity. Phone and email are optional; supplied values remain unique operational lookup keys, while names may repeat. Every authenticated role may create and edit customers; only owner/admin may logically delete them.

Each sale records both the authenticated registrant and responsible employee. Employees are forced to themselves; owner/admin may select an active user. Exact payment allocations and immutable per-item commission/net snapshots are calculated atomically with items, inventory and visits. Valid manager-to-other-non-owner exceptions may cover a service and multiple complete product quantities in the same sale. History and metrics scope employees to their responsible sales.

An owner may remain responsible for a sale. Future owner-attributed sales use the configured commission rates; a zero-rate sale keeps the full amount as barbershop net. The 100% commission exception remains valid only for a non-owner responsible user.

Income responses accept the explicit UTC offsets returned by PostgreSQL `timestamptz`, preventing a committed sale from being reported as failed during response validation.

Dashboard home loads live fixed-customer occurrences from the current Buenos Aires date through Saturday. Strictly future unresolved visits appear under Próximas. When the scheduled time arrives, they move to Sin registrar so the team can still record the outcome. Resueltas displays Asistió or No asistió as read-only text. It does not expose next week's recurring appointments early: Sunday is empty and the agenda rotates when the next Monday begins. Fixed schedules use one ISO weekday plus local time; attended/missed resolution is audited, concurrency-safe and independent from sales. Customer visit detail exposes dates, immutable item prices/subtotals and active-sale totals without employee, registrant, payment, commission or authorization data.

The entire app, including login, supports light and dark themes. The selector is next to the navigation profile and saves the choice in the browser. The first visit follows the system preference. Switching theme preserves the current page, entered values, data and permissions.

## Accepted authentication decisions

- Supabase is database-only; Supabase Auth is excluded.
- Login uses generated username plus administrator-assigned password.
- Username format is normalized `first.last`; collisions receive a numeric suffix and PostgreSQL is authoritative for Unicode transliteration.
- Passwords use Argon2id; sessions are opaque, hashed and revocable.
- Owner/admin authorization is enforced in server handlers and services, not trusted to middleware/proxy alone.
- Logical user deletion preserves audit identity, hides deleted accounts from normal reads and atomically revokes their sessions.
- The SQL installation stays manual and copy/paste friendly under `supabase/queries`.

## Definition of a safe product increment

A module is not complete only because its screen exists. It must validate input, enforce authorization at the server/data boundary, avoid secret leakage, cover critical behavior with tests, document integration requirements and update `context_snapshot.md`.
