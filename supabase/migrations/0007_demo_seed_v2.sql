-- 0007: demo data for the new features, and portal access to the service list.

create policy services_portal_read on public.services for select to authenticated
  using (active and company_id in (
    select c.company_id from public.customers c where c.user_id = (select auth.uid())));

create or replace function public.reset_demo(p_force boolean default false)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  cfg public.demo_config%rowtype;
  v_company uuid;
  v_tom uuid;
  v_owner uuid;
  s_tune uuid; s_furnace uuid; s_duct uuid; s_thermo uuid; s_emerg uuid;
  c_maria uuid; c_james uuid; c_priya uuid; c_henry uuid; c_olivia uuid;
  l_maria uuid; l_james uuid; l_priya uuid; l_henry uuid; l_olivia uuid;
  j_ac uuid; j_furnace uuid; j_thermo uuid; j_duct uuid; j_emerg uuid;
  j_olivia uuid; j_cancel uuid;
  i_paid uuid; i_sent uuid; i_draft uuid;
  p_filter uuid; p_thermostat uuid;
  q_maria uuid; q_james uuid; q_priya uuid;
begin
  if not (select public.is_demo()) then
    raise exception 'not a demo account';
  end if;

  select * into cfg from public.demo_config for update;
  if not p_force and cfg.last_reset is not null
     and cfg.last_reset > now() - interval '10 minutes' then
    return false;
  end if;

  v_company := cfg.company_id; v_tom := cfg.tech_id; v_owner := cfg.owner_id;

  -- visitors may change branding; put it back
  update public.companies
     set name = 'Cool Breeze HVAC', brand_color = '#047857', logo_url = null,
         phone = '(512) 555-0100', email = 'hello@coolbreeze.example'
   where id = v_company;

  -- wipe (children go with their parents)
  delete from public.jobs where company_id = v_company;
  delete from public.invoices where company_id = v_company;
  delete from public.customers where company_id = v_company;
  delete from public.services where company_id = v_company;
  delete from public.parts where company_id = v_company;

  -- services with technician checklists
  insert into public.services (company_id, name, default_price_cents, checklist)
  values (v_company, 'AC tune-up', 12900, '["Check refrigerant level","Clean condenser coils","Replace air filter","Test thermostat","Inspect electrical connections"]') returning id into s_tune;
  insert into public.services (company_id, name, default_price_cents, checklist)
  values (v_company, 'Furnace inspection', 9900, '["Inspect heat exchanger","Check burners and ignition","Test safety controls","Check flue and venting","Replace filter"]') returning id into s_furnace;
  insert into public.services (company_id, name, default_price_cents, checklist)
  values (v_company, 'Duct cleaning', 34900, '["Protect floors and vents","Brush and vacuum supply ducts","Clean return ducts","Sanitise registers","Photograph before and after"]') returning id into s_duct;
  insert into public.services (company_id, name, default_price_cents, checklist)
  values (v_company, 'Thermostat install', 18900, '["Shut off power","Label and remove old wiring","Mount and wire new thermostat","Configure schedule","Show customer how to use it"]') returning id into s_thermo;
  insert into public.services (company_id, name, default_price_cents, checklist)
  values (v_company, 'Emergency repair', 24900, '["Diagnose fault","Quote parts before work","Repair and test","Clean up"]') returning id into s_emerg;

  -- parts
  insert into public.parts (company_id, name, sku, unit_price_cents, stock, low_stock_threshold)
  values (v_company, 'Air filter 16x25x1', 'AF-1625', 1800, 24, 6) returning id into p_filter;
  insert into public.parts (company_id, name, sku, unit_price_cents, stock, low_stock_threshold)
  values (v_company, 'Smart thermostat', 'TH-200', 12900, 5, 3) returning id into p_thermostat;

  -- customers and addresses
  insert into public.customers (company_id, name, email, phone, user_id)
  values (v_company, 'Maria Lopez', 'maria@example.com', '555-0142', cfg.portal_user_id) returning id into c_maria;
  insert into public.customers (company_id, name, email, phone)
  values (v_company, 'James Carter', 'james@example.com', '555-0177') returning id into c_james;
  insert into public.customers (company_id, name, email, phone)
  values (v_company, 'Priya Shah', 'priya@example.com', '555-0123') returning id into c_priya;
  insert into public.customers (company_id, name, email, phone)
  values (v_company, 'Henry Brooks', 'henry@example.com', '555-0190') returning id into c_henry;
  insert into public.customers (company_id, name, email, phone)
  values (v_company, 'Olivia Nguyen', 'olivia@example.com', '555-0165') returning id into c_olivia;

  insert into public.locations (company_id, customer_id, address) values (v_company, c_maria, '42 Oak Street, Austin TX') returning id into l_maria;
  insert into public.locations (company_id, customer_id, address) values (v_company, c_james, '18 Maple Court, Austin TX') returning id into l_james;
  insert into public.locations (company_id, customer_id, address) values (v_company, c_priya, '77 Cedar Lane, Round Rock TX') returning id into l_priya;
  insert into public.locations (company_id, customer_id, address) values (v_company, c_henry, '5 Birch Road, Austin TX') returning id into l_henry;
  insert into public.locations (company_id, customer_id, address) values (v_company, c_olivia, '230 Pine Avenue, Cedar Park TX') returning id into l_olivia;

  insert into public.location_access (location_id, company_id, notes) values
    (l_maria, v_company, 'Gate code 4412. Dog in the backyard, friendly.'),
    (l_james, v_company, 'Key in lockbox on the side door, code 0921.'),
    (l_priya, v_company, 'Park on the street. Ring twice, doorbell is broken.');

  -- jobs across the whole lifecycle
  insert into public.jobs (company_id, customer_id, location_id, service_id, assigned_to, status, scheduled_at, title, description, checklist_state)
  values (v_company, c_maria, l_maria, s_tune, v_tom, 'scheduled', date_trunc('day', now()) + interval '1 day 9 hours',
    'AC not cooling', 'Customer says it blows warm air since Sunday.',
    '[{"label":"Check refrigerant level","done":false},{"label":"Clean condenser coils","done":false},{"label":"Replace air filter","done":false},{"label":"Test thermostat","done":false},{"label":"Inspect electrical connections","done":false}]')
  returning id into j_ac;

  insert into public.jobs (company_id, customer_id, location_id, service_id, assigned_to, status, scheduled_at, title, checklist_state)
  values (v_company, c_maria, l_maria, s_furnace, v_tom, 'completed', date_trunc('day', now()) - interval '3 days' + interval '10 hours',
    'Annual furnace inspection',
    '[{"label":"Inspect heat exchanger","done":true},{"label":"Check burners and ignition","done":true},{"label":"Test safety controls","done":true},{"label":"Check flue and venting","done":true},{"label":"Replace filter","done":true}]')
  returning id into j_furnace;

  insert into public.jobs (company_id, customer_id, location_id, service_id, assigned_to, status, scheduled_at, title, description, checklist_state)
  values (v_company, c_james, l_james, s_thermo, v_tom, 'in_progress', date_trunc('day', now()) + interval '8 hours',
    'Replace thermostat with smart model', 'Customer supplies Wi-Fi password on site.',
    '[{"label":"Shut off power","done":true},{"label":"Label and remove old wiring","done":true},{"label":"Mount and wire new thermostat","done":false},{"label":"Configure schedule","done":false},{"label":"Show customer how to use it","done":false}]')
  returning id into j_thermo;

  insert into public.jobs (company_id, customer_id, location_id, service_id, assigned_to, status, scheduled_at, title, checklist_state)
  values (v_company, c_priya, l_priya, s_duct, v_tom, 'scheduled', date_trunc('day', now()) + interval '2 days 13 hours',
    'Whole-house duct cleaning',
    '[{"label":"Protect floors and vents","done":false},{"label":"Brush and vacuum supply ducts","done":false},{"label":"Clean return ducts","done":false},{"label":"Sanitise registers","done":false},{"label":"Photograph before and after","done":false}]')
  returning id into j_duct;

  insert into public.jobs (company_id, customer_id, location_id, service_id, status, title, description, checklist_state)
  values (v_company, c_henry, l_henry, s_emerg, 'new',
    'No heat, emergency call', 'Called this morning. Needs a dispatcher to assign a technician.',
    '[{"label":"Diagnose fault","done":false},{"label":"Quote parts before work","done":false},{"label":"Repair and test","done":false},{"label":"Clean up","done":false}]')
  returning id into j_emerg;

  insert into public.jobs (company_id, customer_id, location_id, service_id, assigned_to, status, scheduled_at, title, checklist_state)
  values (v_company, c_olivia, l_olivia, s_tune, v_tom, 'completed', date_trunc('day', now()) - interval '6 days' + interval '14 hours',
    'Spring AC tune-up',
    '[{"label":"Check refrigerant level","done":true},{"label":"Clean condenser coils","done":true},{"label":"Replace air filter","done":true},{"label":"Test thermostat","done":true},{"label":"Inspect electrical connections","done":true}]')
  returning id into j_olivia;

  insert into public.jobs (company_id, customer_id, location_id, service_id, status, title, scheduled_at)
  values (v_company, c_henry, l_henry, s_furnace, 'cancelled', 'Furnace inspection',
    date_trunc('day', now()) - interval '1 day' + interval '11 hours')
  returning id into j_cancel;

  -- visit steps and notes
  insert into public.job_steps (company_id, job_id, kind, at, by_user) values
    (v_company, j_furnace, 'on_the_way', now() - interval '3 days 1 hour', v_tom),
    (v_company, j_furnace, 'arrived',    now() - interval '3 days',          v_tom),
    (v_company, j_furnace, 'started',    now() - interval '2 days 23 hours', v_tom),
    (v_company, j_furnace, 'finished',   now() - interval '2 days 22 hours', v_tom),
    (v_company, j_thermo,  'on_the_way', now() - interval '3 hours',         v_tom),
    (v_company, j_thermo,  'arrived',    now() - interval '2 hours 30 minutes', v_tom),
    (v_company, j_thermo,  'started',    now() - interval '2 hours',         v_tom),
    (v_company, j_olivia,  'on_the_way', now() - interval '6 days 1 hour',   v_tom),
    (v_company, j_olivia,  'arrived',    now() - interval '6 days',          v_tom),
    (v_company, j_olivia,  'started',    now() - interval '5 days 23 hours', v_tom),
    (v_company, j_olivia,  'finished',   now() - interval '5 days 22 hours', v_tom);

  insert into public.job_notes (company_id, job_id, author, body, created_at) values
    (v_company, j_furnace, v_tom, 'Heat exchanger clean, no cracks. Replaced filter. Advised customer to service again next autumn.', now() - interval '2 days 22 hours'),
    (v_company, j_thermo,  v_tom, 'Old thermostat had no common wire. Using the spare conductor, works fine.', now() - interval '2 hours'),
    (v_company, j_olivia,  v_tom, 'Low refrigerant, topped up 1.5 lb R410A. Condenser coils were very dirty.', now() - interval '5 days 22 hours'),
    (v_company, j_emerg,   v_owner, 'Customer reachable until 6 pm on 555-0190.', now() - interval '1 hour');

  insert into public.job_parts (company_id, job_id, part_id, quantity, unit_price_cents) values
    (v_company, j_furnace, p_filter, 1, 1800),
    (v_company, j_thermo, p_thermostat, 1, 12900);

  -- invoices: paid, sent (due) and draft
  insert into public.invoices (company_id, job_id, customer_id, status, total_cents, paid_at)
  values (v_company, j_furnace, c_maria, 'paid', 11700, now() - interval '2 days')
  returning id into i_paid;
  insert into public.invoice_items (company_id, invoice_id, description, quantity, unit_price_cents) values
    (v_company, i_paid, 'Furnace inspection', 1, 9900),
    (v_company, i_paid, 'Air filter 16x25x1', 1, 1800);

  insert into public.invoices (company_id, job_id, customer_id, status, total_cents)
  values (v_company, j_olivia, c_olivia, 'sent', 17400)
  returning id into i_sent;
  insert into public.invoice_items (company_id, invoice_id, description, quantity, unit_price_cents) values
    (v_company, i_sent, 'AC tune-up', 1, 12900),
    (v_company, i_sent, 'Refrigerant R410A (1.5 lb)', 1, 4500);

  insert into public.invoices (company_id, job_id, customer_id, status, total_cents)
  values (v_company, j_thermo, c_james, 'draft', 31800)
  returning id into i_draft;
  insert into public.invoice_items (company_id, invoice_id, description, quantity, unit_price_cents) values
    (v_company, i_draft, 'Thermostat install', 1, 18900),
    (v_company, i_draft, 'Smart thermostat', 1, 12900);

  -- job lengths and customer tags
  update public.jobs set duration_minutes = case id
    when j_ac then 90 when j_furnace then 120 when j_thermo then 120
    when j_duct then 240 when j_emerg then 60 when j_olivia then 90 else 60 end
  where company_id = v_company;
  update public.customers set tags = case id
    when c_maria then array['Gold member', 'Dog']
    when c_james then array['Repeat customer']
    when c_priya then array['New customer']
    when c_henry then array['Commercial']
    else '{}'::text[] end
  where company_id = v_company;

  -- quotes: one awaiting approval (with optional extras), one approved, one draft
  insert into public.quotes (company_id, customer_id, location_id, title, intro, terms, tax_bps, status, valid_until, sent_at, total_cents)
  values (v_company, c_maria, l_maria, 'Furnace replacement',
    'Replace the 20-year-old furnace with a high-efficiency model. Includes removal and disposal of the old unit.',
    'Payment is due on completion of the work. This quote is valid until the date shown.',
    825, 'sent', current_date + 30, now() - interval '1 day', 519600)
  returning id into q_maria;
  insert into public.quote_items (company_id, quote_id, description, quantity, unit_price_cents, optional, selected, position) values
    (v_company, q_maria, 'Lennox SL280V furnace, 96% efficiency', 1, 315000, false, true, 0),
    (v_company, q_maria, 'Installation labor and permit', 1, 120000, false, true, 1),
    (v_company, q_maria, 'Extended 10-year parts warranty', 1, 45000, true, true, 2),
    (v_company, q_maria, 'Smart thermostat upgrade', 1, 18900, true, false, 3);

  insert into public.quotes (company_id, customer_id, location_id, job_id, title, intro, tax_bps, status, valid_until, sent_at, responded_at, signature_name, total_cents)
  values (v_company, c_james, l_james, j_thermo, 'Smart thermostat install',
    'Replace your old thermostat with a smart model and set up your schedule.',
    0, 'approved', current_date + 20, now() - interval '5 days', now() - interval '4 days', 'James Carter', 31800)
  returning id into q_james;
  insert into public.quote_items (company_id, quote_id, description, quantity, unit_price_cents, optional, selected, position) values
    (v_company, q_james, 'Thermostat install', 1, 18900, false, true, 0),
    (v_company, q_james, 'Smart thermostat', 1, 12900, false, true, 1);

  insert into public.quotes (company_id, customer_id, location_id, title, intro, tax_bps, status, valid_until, total_cents)
  values (v_company, c_priya, l_priya, 'Annual maintenance plan',
    'Two visits a year to keep your system running: a spring AC tune-up and a fall furnace inspection.',
    0, 'draft', current_date + 30, 22800)
  returning id into q_priya;
  insert into public.quote_items (company_id, quote_id, description, quantity, unit_price_cents, optional, selected, position) values
    (v_company, q_priya, 'Spring AC tune-up', 1, 12900, false, true, 0),
    (v_company, q_priya, 'Fall furnace inspection', 1, 9900, false, true, 1);

  -- customer requests from the portal
  insert into public.service_requests (company_id, customer_id, location_id, service_id, description, preferred_date, preferred_window, status) values
    (v_company, c_maria, l_maria, s_tune, 'The upstairs bedrooms never get cool in the afternoon. Could someone take a look?', current_date + 2, 'morning', 'new');
  insert into public.service_requests (company_id, customer_id, location_id, service_id, description, preferred_date, preferred_window, status)
  values (v_company, c_priya, l_priya, s_duct, 'We would like the ducts cleaned before our new baby arrives.', current_date + 5, 'any', 'quoted');
  update public.quotes set request_id = (select id from public.service_requests where customer_id = c_priya and company_id = v_company limit 1)
   where id = q_priya;

  update public.demo_config set last_reset = now() where id;
  return true;
end $$;

grant execute on function public.reset_demo(boolean) to authenticated;
