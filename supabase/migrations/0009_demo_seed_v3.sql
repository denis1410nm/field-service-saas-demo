-- 0009: demo data for operations features. Wraps the earlier reset function.

alter function public.reset_demo(boolean) rename to reset_demo_base;
revoke all on function public.reset_demo_base(boolean) from public, anon, authenticated;

create function public.reset_demo(p_force boolean default false)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  cfg public.demo_config%rowtype;
  v_co uuid;
  v_ok boolean;
  r record;
  m integer;
  v_job uuid;
  v_inv uuid;
  v_at timestamptz;
  v_price integer;
begin
  v_ok := public.reset_demo_base(p_force);
  if not v_ok then return false; end if;
  select * into cfg from public.demo_config;
  v_co := cfg.company_id;

  update public.companies
     set slug = coalesce(slug, 'cool-breeze'), booking_enabled = true, timezone = 'America/Chicago'
   where id = v_co;

  -- the earlier seed wrote office hours as UTC: make them Austin office hours
  update public.jobs
     set scheduled_at = (scheduled_at at time zone 'UTC') at time zone 'America/Chicago'
   where company_id = v_co and scheduled_at is not null;
  delete from public.notifications where company_id = v_co;

  update public.parts set cost_cents = round(unit_price_cents * 0.55) where company_id = v_co;
  insert into public.parts (company_id, name, sku, unit_price_cents, cost_cents, stock, low_stock_threshold)
  values (v_co, 'Run capacitor 45/5 uF', 'CAP-455', 3900, 1100, 3, 5),
         (v_co, 'Contactor 2-pole', 'CON-2P', 5400, 2200, 11, 4),
         (v_co, 'Refrigerant R-410A (lb)', 'R410A', 4500, 1800, 38, 10);

  insert into public.labor_rates (profile_id, company_id, hourly_cost_cents)
  values (cfg.tech_id, v_co, 3200)
  on conflict (profile_id) do update set hourly_cost_cents = excluded.hourly_cost_cents;

  update public.locations l set lat = p.lat, lng = p.lng
    from (values ('42 Oak%', 30.2849, -97.7341), ('18 Maple%', 30.2500, -97.7700),
                 ('77 Cedar%', 30.5083, -97.6789), ('5 Birch%', 30.3200, -97.7200),
                 ('230 Pine%', 30.5052, -97.8203)) as p(pat, lat, lng)
   where l.company_id = v_co and l.address like p.pat;

  insert into public.tech_positions (profile_id, company_id, lat, lng)
  values (cfg.tech_id, v_co, 30.2672, -97.7431)
  on conflict (profile_id) do update set lat = excluded.lat, lng = excluded.lng, updated_at = now();

  insert into public.maintenance_plans (company_id, customer_id, location_id, service_id, assigned_to,
         name, every_count, every_unit, price_cents, next_date, visit_time)
  select v_co, c.id, l.id, s.id, cfg.tech_id, p.name, p.n, 'month', p.price, current_date + p.days, p.at::time
    from (values ('Maria Lopez', 'Comfort plan: tune-up twice a year', 6, 14900, 9, '10:00', 'AC tune-up'),
                 ('James Carter', 'Quarterly filter service', 3, 5900, 24, '13:00', 'Furnace inspection'),
                 ('Olivia Nguyen', 'Yearly furnace check', 12, 9900, 45, '09:00', 'Furnace inspection'))
         as p(customer, name, n, price, days, at, service)
    join public.customers c on c.company_id = v_co and c.name = p.customer
    join public.locations l on l.customer_id = c.id
    left join public.services s on s.company_id = v_co and s.name = p.service;

  insert into public.payments (company_id, invoice_id, amount_cents, method, created_at)
  select i.company_id, i.id, i.total_cents, 'other', coalesce(i.paid_at, now())
    from public.invoices i
   where i.company_id = v_co and i.status = 'paid' and i.total_cents > 0
     and not exists (select 1 from public.payments p where p.invoice_id = i.id);

  -- two more visits today, so the map has a route worth optimising
  insert into public.jobs (company_id, customer_id, location_id, service_id, assigned_to, status,
                           scheduled_at, title)
  select v_co, c.id, l.id, s.id, cfg.tech_id, 'scheduled',
         (current_date + p.at::time) at time zone 'America/Chicago', s.name
    from (values ('Olivia Nguyen', '11:00', 'Furnace inspection'),
                 ('Priya Shah', '14:00', 'AC tune-up')) as p(customer, at, service)
    join public.customers c on c.company_id = v_co and c.name = p.customer
    join public.locations l on l.customer_id = c.id
    join public.services s on s.company_id = v_co and s.name = p.service;

  -- six months of finished work, so reports have something to show
  for m in 1..6 loop
    for r in
      select c.id as customer_id, l.id as location_id, s.id as service_id, s.name,
             s.default_price_cents as price, row_number() over (order by c.name, s.name) as n
        from public.customers c
        join public.locations l on l.customer_id = c.id
        join public.services s on s.company_id = c.company_id
       where c.company_id = v_co
       order by md5(c.name || s.name || m::text)
       limit 4 + (7 - m) / 2
    loop
      v_at := date_trunc('month', now()) - make_interval(months => m)
              + make_interval(days => (r.n * 3 % 26)::integer, hours => 15);
      v_price := r.price + (r.n * 700)::integer;
      insert into public.jobs (company_id, customer_id, location_id, service_id, assigned_to, status,
                               scheduled_at, title, created_at)
      values (v_co, r.customer_id, r.location_id, r.service_id, cfg.tech_id, 'completed', v_at, r.name, v_at)
      returning id into v_job;
      insert into public.job_steps (company_id, job_id, kind, at, by_user) values
        (v_co, v_job, 'started', v_at, cfg.tech_id),
        (v_co, v_job, 'finished', v_at + make_interval(mins => (50 + r.n * 9 % 90)::integer), cfg.tech_id);
      insert into public.invoices (company_id, job_id, customer_id, status, total_cents, created_at)
      values (v_co, v_job, r.customer_id, 'sent', v_price, v_at) returning id into v_inv;
      insert into public.invoice_items (company_id, invoice_id, description, quantity, unit_price_cents)
      values (v_co, v_inv, r.name, 1, v_price);
      insert into public.payments (company_id, invoice_id, amount_cents, method, created_at)
      values (v_co, v_inv, v_price, (array['cash', 'check', 'bank'])[1 + (r.n % 3)::integer], v_at + interval '2 days');
      update public.invoices set paid_at = v_at + interval '2 days' where id = v_inv;
    end loop;
  end loop;

  -- keep the outbox short: drop messages created by back-filled history
  delete from public.notifications
   where company_id = v_co and kind in ('payment_receipt', 'invoice_sent', 'review_request');
  return true;
end $$;

revoke all on function public.reset_demo(boolean) from public, anon;
grant execute on function public.reset_demo(boolean) to authenticated;
