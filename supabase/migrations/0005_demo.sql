-- Public demo: three pre-made accounts (owner, technician, customer) share one
-- demo company. reset_demo() wipes that company's business data and re-creates
-- realistic sample data, so visitors can click around and nothing stays broken.
--
-- Prerequisite: the demo users already exist in Supabase Auth (owner, technician
-- and customer) and the owner has already created the company.

create table public.demo_config (
  id boolean primary key default true check (id), -- single row
  company_id uuid not null references public.companies (id) on delete cascade,
  owner_id uuid not null,
  tech_id uuid not null,
  portal_user_id uuid not null,
  last_reset timestamptz
);

-- No policies and no grants: only the SECURITY DEFINER functions below can read it.
alter table public.demo_config enable row level security;
revoke all on public.demo_config from anon, authenticated;

insert into public.demo_config (company_id, owner_id, tech_id, portal_user_id)
select p.company_id, p.id, t.id, u.id
from public.profiles p
join auth.users ou on ou.id = p.id and ou.email = 'owner@demo-field-service.example.com'
cross join (select id from auth.users where email = 'tech@demo-field-service.example.com') t
cross join (select id from auth.users where email = 'maria@demo-field-service.example.com') u;

create function public.is_demo()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.demo_config d
    where d.company_id = (select public.auth_company_id())
       or d.portal_user_id = (select auth.uid())
  )
$$;

revoke all on function public.is_demo() from public, anon;
grant execute on function public.is_demo() to authenticated;

create function public.reset_demo(p_force boolean default false)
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

  update public.demo_config set last_reset = now() where id;
  return true;
end $$;

revoke all on function public.reset_demo(boolean) from public, anon;
grant execute on function public.reset_demo(boolean) to authenticated;
