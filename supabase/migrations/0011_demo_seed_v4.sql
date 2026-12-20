-- 0011: demo data for equipment, forms, packages and time off.

alter function public.reset_demo(boolean) rename to reset_demo_v3;
revoke all on function public.reset_demo_v3(boolean) from public, anon, authenticated;

create function public.reset_demo(p_force boolean default false)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  cfg public.demo_config%rowtype;
  v_co uuid;
  v_tpl uuid;
  v_svc uuid;
  v_eq uuid;
  v_quote uuid;
  r record;
begin
  if not public.reset_demo_v3(p_force) then return false; end if;
  select * into cfg from public.demo_config;
  v_co := cfg.company_id;

  delete from public.form_templates where company_id = v_co;
  delete from public.time_off where company_id = v_co;

  for r in
    select c.id as customer_id, l.id as location_id, e.*
      from (values ('Maria Lopez', 'Furnace', 'Lennox', 'SL280V', 'LX-58213', 2019, 2029),
                   ('Maria Lopez', 'AC condenser', 'Carrier', '24ACC6', 'CR-99104', 2021, 2031),
                   ('James Carter', 'Thermostat', 'Honeywell', 'T10 Pro', 'HW-10422', 2026, 2027),
                   ('Priya Shah', 'Heat pump', 'Trane', 'XR15', 'TR-30551', 2017, 2022))
        as e(customer, kind, brand, model, serial, installed, warranty)
      join public.customers c on c.company_id = v_co and c.name = e.customer
      join public.locations l on l.customer_id = c.id
  loop
    insert into public.equipment (company_id, customer_id, location_id, kind, brand, model, serial,
                                  installed_on, warranty_until)
    values (v_co, r.customer_id, r.location_id, r.kind, r.brand, r.model, r.serial,
            make_date(r.installed, 4, 12), make_date(r.warranty, 4, 12))
    returning id into v_eq;
    update public.jobs set equipment_id = v_eq
     where company_id = v_co and customer_id = r.customer_id and equipment_id is null;
  end loop;

  select id into v_svc from public.services where company_id = v_co and name = 'AC tune-up';
  insert into public.form_templates (company_id, service_id, name, fields)
  values (v_co, v_svc, 'AC readings', '[
    {"label":"Suction pressure","type":"number","unit":"psi","required":true},
    {"label":"Supply air temperature","type":"number","unit":"F","required":true},
    {"label":"Condensate drain is clear","type":"check","required":true},
    {"label":"Recommendations","type":"text","required":false}]'::jsonb)
  returning id into v_tpl;
  insert into public.job_forms (company_id, job_id, template_id, name, fields)
  select j.company_id, j.id, v_tpl, 'AC readings', t.fields
    from public.jobs j join public.form_templates t on t.id = v_tpl
   where j.company_id = v_co and j.service_id = v_svc
  on conflict (job_id, template_id) do nothing;
  update public.job_forms f
     set answers = '{"0":"118","1":"55","2":"true","3":"Replace the filter every 3 months."}'::jsonb,
         completed_at = now()
    from public.jobs j
   where j.id = f.job_id and j.company_id = v_co and j.status = 'completed';

  -- a finished visit for the portal customer, signed, so she has a report
  insert into public.job_signatures (job_id, company_id, signer_name, image)
  select j.id, v_co, c.name,
         'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
    from public.jobs j join public.customers c on c.id = j.customer_id
   where j.company_id = v_co and c.name = 'Maria Lopez' and j.status = 'completed';

  -- a quote with three packages
  insert into public.quotes (company_id, customer_id, location_id, title, intro, tax_bps, status,
                             sent_at, valid_until, total_cents)
  select v_co, c.id, l.id, 'New air conditioner: pick your package',
         'Your current unit is near the end of its life. Choose the package that fits you.',
         825, 'sent', now(), current_date + 30, 0
    from public.customers c join public.locations l on l.customer_id = c.id
   where c.company_id = v_co and c.name = 'Maria Lopez'
  returning id into v_quote;
  insert into public.quote_items (company_id, quote_id, description, quantity, unit_price_cents, optional, selected, position, tier)
  values (v_co, v_quote, '14 SEER2 unit, installed', 1, 420000, false, true, 0, 'good'),
         (v_co, v_quote, '16 SEER2 two-stage unit, installed', 1, 540000, false, true, 1, 'better'),
         (v_co, v_quote, '10-year parts and labor warranty', 1, 45000, false, true, 2, 'better'),
         (v_co, v_quote, '18 SEER2 variable-speed unit, installed', 1, 690000, false, true, 3, 'best'),
         (v_co, v_quote, '10-year parts and labor warranty', 1, 45000, false, true, 4, 'best'),
         (v_co, v_quote, 'Smart thermostat', 1, 18900, false, true, 5, 'best'),
         (v_co, v_quote, 'Haul away the old unit', 1, 9500, false, true, 6, null),
         (v_co, v_quote, 'UV air purifier', 1, 39900, true, false, 7, null);

  insert into public.work_hours (profile_id, company_id) values (cfg.tech_id, v_co)
  on conflict (profile_id) do update set days = '{1,2,3,4,5}', day_start = '08:00', day_end = '17:00';
  insert into public.time_off (company_id, profile_id, starts_on, ends_on, reason)
  values (v_co, cfg.tech_id, current_date + 8, current_date + 9, 'Training');

  delete from public.notifications where company_id = v_co and kind = 'quote_sent';
  return true;
end $$;

revoke all on function public.reset_demo(boolean) from public, anon;
grant execute on function public.reset_demo(boolean) to authenticated;
