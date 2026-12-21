-- Run after 048_product_category_commissions.sql.
begin;

-- Preserve the installed reader and writer fixes. These RPCs verify the
-- actor's stored role before returning income and subscription financials.
do $migration$
declare
  rule record;
  target regprocedure;
  definition text;
begin
  for rule in select * from (values
    ('get_income_detail(uuid,boolean,uuid)',
     'if actor_role_id = 3 then', 'if actor_role_id <> 1 then', 1),
    ('list_incomes(uuid,boolean,uuid,date,date,uuid,text,text,text,integer,integer)',
     'requester_role_id in (1, 2)', 'requester_role_id = 1', 1),
    ('list_fixed_customer_months(uuid,boolean,text,uuid)',
     'if can_view_all and actor_role in (''owner'', ''admin'') and filter_employee_id is not null then',
     'if can_view_all and actor_role = ''owner'' and filter_employee_id is not null then', 1),
    ('list_fixed_customer_months(uuid,boolean,text,uuid)',
     'elsif can_view_all and actor_role in (''owner'', ''admin'') then',
     'elsif can_view_all and actor_role = ''owner'' then', 1),
    ('list_fixed_customer_months(uuid,boolean,text,uuid)',
     ') || case when actor_role in (''owner'', ''admin'')',
     ') || case when actor_role = ''owner''', 1),
    ('list_fixed_customer_months(uuid,boolean,text,uuid)',
     '''employeeEarning'', coalesce(i.commission_total, 0)',
     '''employeeEarning'', case when actor_role = ''owner'' or att.employee_id = actor_user_id then coalesce(i.commission_total, 0) else 0 end', 1),
    ('list_fixed_customer_months(uuid,boolean,text,uuid)',
     '''incomeId'', att.income_id',
     '''incomeId'', case when actor_role = ''owner'' or att.employee_id = actor_user_id then att.income_id end', 1),
    ('pay_fixed_customer_month(uuid,uuid,uuid,text,jsonb)',
     'select id, request_fingerprint, source_type, fixed_customer_id, fixed_period',
     'select id, request_fingerprint, source_type, fixed_customer_id, fixed_period, employee_id', 1),
    ('pay_fixed_customer_month(uuid,uuid,uuid,text,jsonb)',
     'if actor_role = ''employee'' then', 'if actor_role <> ''owner'' then', 2),
    ('pay_fixed_customer_month(uuid,uuid,uuid,text,jsonb)',
     '      return public.fixed_customer_month_as_employee_json(existing_income.id);',
     $new$      if actor_role = 'admin' and existing_income.employee_id is distinct from actor_user_id then
        raise exception using errcode = '42501', message = 'FIXED_MONTH_RESPONSIBLE_REQUIRED';
      end if;
      return public.fixed_customer_month_as_employee_json(existing_income.id);$new$, 1),
    ('pay_fixed_customer_month(uuid,uuid,uuid,text,jsonb)',
     'from public.compute_fixed_subscription_payments(monthly_price, payment_items);',
     $new$from public.compute_fixed_subscription_payments(monthly_price, payment_items);

  if actor_role = 'admin' and responsible_employee_id is distinct from actor_user_id then
    raise exception using errcode = '42501', message = 'FIXED_MONTH_RESPONSIBLE_REQUIRED';
  end if;$new$, 1),
    ('update_user_profile(uuid,uuid,boolean,text,boolean,text,boolean,smallint,boolean,boolean,boolean,smallint,boolean,smallint)',
     $old$   perform set_config('app.actor_user_id', actor_user_id::text, true);$old$,
     $new$   perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('bastardos_active_owner', 0));
   if actor_role_id <> 1 and (
     (set_role_id and new_role_id = 1)
     or (set_role_id and actor_user_id = target_user_id)
     or exists (select 1 from public.users where id = target_user_id and role_id = 1 and deleted_at is null)
   ) then
     raise exception using errcode = '42501', message = 'OWNER_REQUIRED';
   end if;
   perform set_config('app.actor_user_id', actor_user_id::text, true);$new$, 1),
    ('soft_delete_user(uuid,uuid,timestamptz)',
     '  if target_user_id = actor_user_id then',
     $new$  if target_role_id = 1 and not exists (
    select 1 from public.users where id = actor_user_id and role_id = 1 and is_active and deleted_at is null
  ) then
    raise exception using errcode = '42501', message = 'OWNER_REQUIRED';
  end if;

  if target_user_id = actor_user_id then$new$, 1)
  ) as rules(signature, old_sql, new_sql, expected_count)
  loop
    target := pg_catalog.to_regprocedure('public.' || rule.signature);
    definition := pg_catalog.pg_get_functiondef(target);
    if definition is not null and cardinality(string_to_array(definition, rule.new_sql)) - 1 = rule.expected_count then
      continue;
    end if;
    if definition is null or cardinality(string_to_array(definition, rule.old_sql)) - 1 <> rule.expected_count then
      raise exception using errcode = 'P0001', message = 'OWNER_FINANCIAL_VISIBILITY_TARGET_UNEXPECTED',
        detail = rule.signature || ': ' || rule.old_sql;
    end if;
    execute replace(definition, rule.old_sql, rule.new_sql);
  end loop;
end;
$migration$;

-- Define this RPC directly so existing installations can use different
-- formatting in the earlier function body.
create or replace function public.get_fixed_customer_month(
  actor_user_id uuid,
  can_view_all boolean,
  target_customer_id uuid,
  target_period text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor_role text;
  effective_employee_id uuid;
  result jsonb;
begin
  select case role_id when 1 then 'owner' when 2 then 'admin' when 3 then 'employee' end
    into actor_role
  from public.users
  where id = actor_user_id and is_active and deleted_at is null;
  if actor_role is null then
    raise exception using errcode = '22023', message = 'INVALID_ACTOR';
  end if;

  effective_employee_id := case
    when can_view_all and actor_role = 'owner' then null
    else actor_user_id
  end;
  if not exists (
    select 1 from public.customer_fixed_schedules
    where customer_id = target_customer_id and is_active
      and (effective_employee_id is null or responsible_user_id = effective_employee_id)
  ) then
    return null;
  end if;

  select case
    when actor_role = 'owner' then public.fixed_customer_month_as_json(att.income_id)
    when att.employee_id = actor_user_id then public.fixed_customer_month_as_employee_json(att.income_id)
    else public.fixed_customer_month_as_employee_json(att.income_id)
      || jsonb_build_object('employeeEarning', 0, 'incomeId', null)
    end into result
  from public.fixed_customer_monthly_payment_attempts att
  where att.customer_id = target_customer_id
    and att.period = target_period and att.status = 'active'
  limit 1;
  if result is not null then
    return result;
  end if;

  return public.synthesize_pending_fixed_customer_month(
    target_customer_id, target_period,
    case when actor_role = 'owner' then 'owner' else 'employee' end
  );
end;
$$;

revoke execute on function public.get_fixed_customer_month(uuid, boolean, uuid, text)
  from public, anon, authenticated;
grant execute on function public.get_fixed_customer_month(uuid, boolean, uuid, text)
  to service_role;

create or replace function public.void_income(target_income_id uuid, actor_user_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor_role_id smallint;
  income_source text;
  responsible_id uuid;
begin
  select role_id into actor_role_id from public.users
  where id = actor_user_id and role_id in (1, 2) and is_active and deleted_at is null;
  if not found then
    raise exception using errcode = '42501', message = 'MANAGER_REQUIRED';
  end if;

  select source_type, employee_id into income_source, responsible_id
  from public.incomes where id = target_income_id for update;
  if not found or (actor_role_id = 2 and responsible_id <> actor_user_id) then
    return null;
  end if;
  if income_source = 'chair_rental' then
    raise exception using errcode = '42501', message = 'CHAIR_RENTAL_CANONICAL_VOID_REQUIRED';
  end if;
  return public.void_income_045_base(target_income_id, actor_user_id);
end;
$$;

notify pgrst, 'reload schema';
commit;
