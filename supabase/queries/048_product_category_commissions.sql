-- Run after 047_income_free_customer_name.sql.
begin;

alter table public.product_categories
  add column if not exists commission_enabled boolean not null default true;

-- Keep deactivation and a simultaneous commission update atomic. The
-- existing function authorizes the manager and locks the category row.
create or replace function public.deactivate_product_category(
  actor_user_id uuid, target_category_id uuid, new_commission_enabled boolean
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  category_id uuid;
begin
  category_id := public.deactivate_product_category(actor_user_id, target_category_id);
  update public.product_categories
  set commission_enabled = new_commission_enabled, updated_by = actor_user_id
  where id = category_id and commission_enabled is distinct from new_commission_enabled;
  return category_id;
end;
$$;

revoke execute on function public.deactivate_product_category(uuid, uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.deactivate_product_category(uuid, uuid, boolean)
  to service_role;

-- Patch the installed writer to preserve the existing fixes and its callers,
-- including the free-name wrapper. Read categories once after product locks
-- so rollups and individual item snapshots use the same policy for the sale.
do $patch$
declare
  target regprocedure := pg_catalog.to_regprocedure(
    'public.create_income(uuid,uuid,uuid,uuid,uuid,jsonb,jsonb,boolean,jsonb,jsonb)'
  );
  definition text;
  patched_definition text;
  edit record;
  category_snapshot_sql text := $sql$
  select coalesce(array_agg(p.id), '{}'::uuid[])
  into non_commissionable_products
  from pg_catalog.jsonb_array_elements(normalized_products) as item
  join public.products p on p.id = (item->>'productId')::uuid
  join public.product_categories c on c.id = p.category_id
  where not c.commission_enabled;

$sql$;
begin
  definition := pg_catalog.pg_get_functiondef(target);
  if definition is null or strpos(definition, 'employee_record.product_commission_enabled') = 0 then
    raise exception using errcode = 'P0001', message = 'CREATE_INCOME_CATEGORY_COMMISSION_TARGET_UNEXPECTED';
  end if;
  patched_definition := definition;

  for edit in
    select * from (values
      ('any_full_product boolean;',
       'any_full_product boolean;' || chr(10) || '  non_commissionable_products uuid[];', 1),
      ('  -- Payment validation needs the authoritative charged product total before',
       category_snapshot_sql || '  -- Payment validation needs the authoritative charged product total before', 1),
      ('''grantFullCommission'', requested.full_commission,',
       '''grantFullCommission'', requested.full_commission and not (p.id = any(non_commissionable_products)),', 2),
      ('when requested.full_commission and not (employee_record.role_id=3 and not employee_record.product_commission_enabled) then 100',
       'when p.id = any(non_commissionable_products) then 0' || chr(10) ||
       '          when requested.full_commission and not (employee_record.role_id=3 and not employee_record.product_commission_enabled) then 100', 1),
      ('when line_grant and not (employee_record.role_id=3 and not employee_record.product_commission_enabled) then 100',
       'when line_product_id = any(non_commissionable_products) then 0' || chr(10) ||
       '        when line_grant and not (employee_record.role_id=3 and not employee_record.product_commission_enabled) then 100', 1)
    ) as edits(old_sql, new_sql, expected_count)
  loop
    if cardinality(string_to_array(patched_definition, edit.new_sql)) - 1 = edit.expected_count then
      continue;
    end if;
    if cardinality(string_to_array(patched_definition, edit.old_sql)) - 1 <> edit.expected_count then
      raise exception using errcode = 'P0001', message = 'CREATE_INCOME_CATEGORY_COMMISSION_TARGET_UNEXPECTED',
        detail = edit.old_sql;
    end if;
    patched_definition := replace(patched_definition, edit.old_sql, edit.new_sql);
  end loop;

  if patched_definition <> definition then
    execute patched_definition;
  end if;
end;
$patch$;

notify pgrst, 'reload schema';

commit;
