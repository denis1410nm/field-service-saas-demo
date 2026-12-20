-- 0008: price book and stock, labor cost, maintenance plans, customer
-- notifications, online booking, partial payments and deposits, map positions.
-- Everything is additive: the previous app version keeps working.

-- --------------------------------------------------------------------- columns
alter table public.companies
  add column timezone text not null default 'America/Chicago',
  add column slug text unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  add column booking_enabled boolean not null default false;

alter table public.parts add column cost_cents integer not null default 0 check (cost_cents >= 0);
alter table public.job_parts add column cost_cents integer not null default 0 check (cost_cents >= 0);
alter table public.locations
  add column lat double precision check (lat between -90 and 90),
  add column lng double precision check (lng between -180 and 180);
alter table public.quotes
  add column deposit_percent integer not null default 0 check (deposit_percent between 0 and 100);
alter table public.invoices
  add column deposit_cents integer not null default 0 check (deposit_cents >= 0),
  add column due_date date;
alter table public.service_requests
  add column source text not null default 'portal' check (source in ('portal', 'online'));
-- Lets a note written offline be sent twice without being saved twice.
alter table public.job_notes add column client_id uuid unique;

-- ------------------------------------------------------------------ labor cost
-- Kept apart from profiles: people can edit their own profile row.
create table public.labor_rates (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  hourly_cost_cents integer not null check (hourly_cost_cents between 0 and 100000)
);
alter table public.labor_rates enable row level security;
create policy labor_rates_owner on public.labor_rates for all to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.auth_role()) = 'owner')
  with check (company_id = (select public.auth_company_id()) and (select public.auth_role()) = 'owner'
              and profile_id in (select id from public.profiles
                                 where company_id = (select public.auth_company_id())));
grant select, insert, update, delete on public.labor_rates to authenticated;

-- ------------------------------------------------------------- parts and stock
-- Technicians used to be able to insert a job part with any price.
drop policy job_parts_tech_insert on public.job_parts;

create function public.move_stock()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.parts set stock = stock - new.quantity where id = new.part_id;
    return new;
  end if;
  update public.parts set stock = stock + old.quantity where id = old.part_id;
  return old;
end $$;
create trigger job_parts_stock after insert or delete on public.job_parts
  for each row execute function public.move_stock();

create function public.can_work_job(p_job uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.jobs j
    where j.id = p_job
      and j.company_id = (select public.auth_company_id())
      and ((select public.is_staff()) or j.assigned_to = (select auth.uid())))
$$;

create function public.add_job_part(p_job uuid, p_part uuid, p_quantity integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.can_work_job(p_job) then raise exception 'not allowed'; end if;
  insert into public.job_parts (company_id, job_id, part_id, quantity, unit_price_cents, cost_cents)
  select p.company_id, p_job, p.id, p_quantity, p.unit_price_cents, p.cost_cents
    from public.parts p
   where p.id = p_part and p.company_id = (select public.auth_company_id())
  returning id into v_id;
  if v_id is null then raise exception 'part not found'; end if;
  return v_id;
end $$;

create function public.remove_job_part(p_item uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from public.job_parts jp where jp.id = p_item and public.can_work_job(jp.job_id);
  return found;
end $$;

-- ----------------------------------------------------------- maintenance plans
create table public.maintenance_plans (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  location_id uuid not null references public.locations (id) on delete cascade,
  service_id uuid references public.services (id) on delete set null,
  assigned_to uuid references public.profiles (id) on delete set null,
  name text not null check (char_length(name) between 2 and 120),
  every_count integer not null default 6 check (every_count between 1 and 24),
  every_unit text not null default 'month' check (every_unit in ('week', 'month')),
  price_cents integer not null default 0 check (price_cents >= 0),
  duration_minutes integer not null default 60 check (duration_minutes between 15 and 720),
  visit_time time not null default '09:00',
  next_date date not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index maintenance_plans_company_idx on public.maintenance_plans (company_id);
alter table public.maintenance_plans enable row level security;
create policy plans_staff_all on public.maintenance_plans for all to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.is_staff()))
  with check (company_id = (select public.auth_company_id()) and (select public.is_staff())
              and customer_id in (select id from public.customers
                                  where company_id = (select public.auth_company_id()))
              and location_id in (select id from public.locations l
                                  where l.customer_id = maintenance_plans.customer_id));
create policy plans_portal_read on public.maintenance_plans for select to authenticated
  using (customer_id in (select public.portal_customer_ids()));
grant select, insert, update, delete on public.maintenance_plans to authenticated;

alter table public.jobs
  add column plan_id uuid references public.maintenance_plans (id) on delete set null,
  add column plan_date date;
create unique index jobs_plan_visit_idx on public.jobs (plan_id, plan_date);

-- Creates the visits that fall due within p_days. Safe to run any number of times.
create function public.generate_plan_jobs(p_days integer default 14)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  pl public.maintenance_plans%rowtype;
  v_company uuid := (select public.auth_company_id());
  v_tz text;
  v_list jsonb;
  v_date date;
  v_made integer := 0;
  v_rows integer;
  v_guard integer;
begin
  if not (select public.is_staff()) then raise exception 'not allowed'; end if;
  select timezone into v_tz from public.companies where id = v_company;
  for pl in
    select * from public.maintenance_plans
    where company_id = v_company and active
    for update
  loop
    v_date := pl.next_date;
    v_guard := 0;
    while v_date <= current_date + least(greatest(p_days, 0), 90) and v_guard < 12 loop
      select coalesce((select jsonb_agg(jsonb_build_object('label', x, 'done', false))
                         from jsonb_array_elements_text(s.checklist) x), '[]'::jsonb)
        into v_list from public.services s where s.id = pl.service_id;
      insert into public.jobs (company_id, customer_id, location_id, service_id, assigned_to,
                               status, scheduled_at, duration_minutes, title, checklist_state,
                               plan_id, plan_date)
      values (v_company, pl.customer_id, pl.location_id, pl.service_id, pl.assigned_to,
              'scheduled', (v_date + pl.visit_time) at time zone v_tz, pl.duration_minutes,
              pl.name, coalesce(v_list, '[]'::jsonb), pl.id, v_date)
      on conflict (plan_id, plan_date) do nothing;
      get diagnostics v_rows = row_count;
      v_made := v_made + v_rows;
      v_date := (v_date + case pl.every_unit
                   when 'week' then make_interval(weeks => pl.every_count)
                   else make_interval(months => pl.every_count) end)::date;
      v_guard := v_guard + 1;
    end loop;
    update public.maintenance_plans set next_date = v_date where id = pl.id;
  end loop;
  return v_made;
end $$;

-- ------------------------------------------------------------- notifications
create table public.notification_settings (
  company_id uuid primary key references public.companies (id) on delete cascade,
  quote_sent boolean not null default true,
  job_scheduled boolean not null default true,
  on_the_way boolean not null default true,
  visit_reminder boolean not null default true,
  invoice_sent boolean not null default true,
  payment_receipt boolean not null default true,
  review_request boolean not null default true,
  payment_reminder boolean not null default true,
  review_url text check (review_url is null or review_url ~ '^https://')
);
alter table public.notification_settings enable row level security;
create policy notification_settings_read on public.notification_settings for select to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.is_staff()));
create policy notification_settings_owner on public.notification_settings for all to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.auth_role()) = 'owner')
  with check (company_id = (select public.auth_company_id()) and (select public.auth_role()) = 'owner');
grant select, insert, update on public.notification_settings to authenticated;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  kind text not null,
  channel text not null check (channel in ('email', 'sms')),
  to_address text not null,
  subject text not null,
  body text not null,
  status text not null default 'queued' check (status in ('queued', 'sent', 'simulated', 'failed')),
  error text,
  dedupe_key text not null unique,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index notifications_company_idx on public.notifications (company_id, created_at desc);
alter table public.notifications enable row level security;
create policy notifications_staff_read on public.notifications for select to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.is_staff()));
-- Staff may only record what happened to a message, not write new ones.
create policy notifications_staff_update on public.notifications for update to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.is_staff()))
  with check (company_id = (select public.auth_company_id()) and (select public.is_staff()));
grant select on public.notifications to authenticated;
grant update (status, error, sent_at) on public.notifications to authenticated;

-- Internal helper. Never callable through the API.
create function public.queue_notification(
  p_customer uuid, p_kind text, p_subject text, p_body text, p_key text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  c public.customers%rowtype;
  s jsonb;
  v_name text;
  v_channel text;
  v_to text;
begin
  select * into c from public.customers where id = p_customer;
  if not found then return false; end if;
  select to_jsonb(n) into s from public.notification_settings n where n.company_id = c.company_id;
  if coalesce((s ->> p_kind)::boolean, true) is false then return false; end if;
  -- "On the way" is time critical, so it goes by text when there is a phone.
  if (p_kind = 'on_the_way' and coalesce(c.phone, '') <> '') or coalesce(c.email, '') = '' then
    v_channel := 'sms'; v_to := c.phone;
  else
    v_channel := 'email'; v_to := c.email;
  end if;
  if coalesce(v_to, '') = '' then return false; end if;
  select name into v_name from public.companies where id = c.company_id;
  insert into public.notifications (company_id, customer_id, kind, channel, to_address, subject, body, dedupe_key)
  values (c.company_id, c.id, p_kind, v_channel, v_to, p_subject,
          'Hi ' || split_part(c.name, ' ', 1) || ', ' || p_body || E'\n\n' || v_name, p_key)
  on conflict (dedupe_key) do nothing;
  return found;
end $$;

create function public.local_time_text(p_company uuid, p_at timestamptz)
returns text language sql stable security definer set search_path = '' as $$
  select to_char(p_at at time zone c.timezone, 'Dy, Mon FMDD "at" FMHH12:MI AM')
  from public.companies c where c.id = p_company
$$;

create function public.notify_job()
returns trigger language plpgsql security definer set search_path = '' as $$
declare s public.notification_settings%rowtype;
begin
  if new.scheduled_at is not null and new.status in ('new', 'scheduled')
     and (tg_op = 'INSERT' or old.scheduled_at is distinct from new.scheduled_at)
     and new.scheduled_at > now() then
    perform public.queue_notification(new.customer_id, 'job_scheduled', 'Your visit is booked',
      'your visit "' || new.title || '" is booked for ' || public.local_time_text(new.company_id, new.scheduled_at) || '.',
      'scheduled:' || new.id || ':' || extract(epoch from new.scheduled_at)::bigint);
  end if;
  if tg_op = 'UPDATE' and new.status = 'completed' and old.status is distinct from 'completed' then
    select * into s from public.notification_settings where company_id = new.company_id;
    perform public.queue_notification(new.customer_id, 'review_request', 'How did we do?',
      'thanks for choosing us for "' || new.title || '". Would you leave us a short review?'
        || coalesce(' ' || s.review_url, ''),
      'review:' || new.id);
  end if;
  return new;
end $$;
create trigger jobs_notify after insert or update on public.jobs
  for each row execute function public.notify_job();

create function public.notify_step()
returns trigger language plpgsql security definer set search_path = '' as $$
declare j public.jobs%rowtype;
begin
  if new.kind = 'on_the_way' then
    select * into j from public.jobs where id = new.job_id;
    perform public.queue_notification(j.customer_id, 'on_the_way', 'Your technician is on the way',
      'your technician is on the way for "' || j.title || '".', 'otw:' || j.id);
  end if;
  return new;
end $$;
create trigger job_steps_notify after insert on public.job_steps
  for each row execute function public.notify_step();

create function public.notify_quote()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'sent' and old.status is distinct from 'sent' then
    perform public.queue_notification(new.customer_id, 'quote_sent', 'Your quote is ready',
      'your quote #' || new.number || ' "' || new.title || '" is ready to review in your portal.',
      'quote:' || new.id || ':' || extract(epoch from now())::bigint);
  end if;
  return new;
end $$;
create trigger quotes_notify after update on public.quotes
  for each row execute function public.notify_quote();

-- ------------------------------------------------------------------ payments
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  amount_cents integer not null check (amount_cents > 0),
  method text not null check (method in ('card', 'cash', 'check', 'bank', 'other')),
  note text check (char_length(note) <= 200),
  stripe_session_id text unique,
  created_at timestamptz not null default now()
);
create index payments_invoice_idx on public.payments (invoice_id);
create index payments_company_idx on public.payments (company_id, created_at);

insert into public.payments (company_id, invoice_id, amount_cents, method, created_at)
select company_id, id, total_cents, 'other', coalesce(paid_at, created_at)
  from public.invoices where status = 'paid' and total_cents > 0;

alter table public.payments enable row level security;
create policy payments_staff_read on public.payments for select to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.is_staff()));
-- Card payments are only written by record_card_payment().
create policy payments_staff_insert on public.payments for insert to authenticated
  with check (company_id = (select public.auth_company_id()) and (select public.is_staff())
              and method <> 'card' and stripe_session_id is null
              and invoice_id in (select id from public.invoices
                                 where company_id = (select public.auth_company_id())));
create policy payments_portal_read on public.payments for select to authenticated
  using (invoice_id in (select id from public.invoices
                        where customer_id in (select public.portal_customer_ids())));
grant select, insert on public.payments to authenticated;

create function public.check_payment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare i public.invoices%rowtype; v_paid bigint;
begin
  select * into i from public.invoices where id = new.invoice_id for update;
  if new.method <> 'card' then
    select coalesce(sum(amount_cents), 0) into v_paid from public.payments where invoice_id = i.id;
    if i.status = 'void' or i.company_id <> new.company_id
       or v_paid + new.amount_cents > i.total_cents then
      raise exception 'payment exceeds the balance';
    end if;
  end if;
  return new;
end $$;
create trigger payments_check before insert on public.payments
  for each row execute function public.check_payment();

create function public.apply_payment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_paid bigint;
begin
  select coalesce(sum(amount_cents), 0) into v_paid from public.payments where invoice_id = new.invoice_id;
  update public.invoices set status = 'paid', paid_at = now()
   where id = new.invoice_id and status in ('draft', 'sent') and v_paid >= total_cents;
  return new;
end $$;
create trigger payments_apply after insert on public.payments
  for each row execute function public.apply_payment();

-- "Mark paid" records the rest of the balance, so reports stay right.
create function public.invoice_after_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_paid bigint;
begin
  if new.status = 'sent' and old.status is distinct from 'sent' then
    perform public.queue_notification(new.customer_id, 'invoice_sent', 'Your invoice',
      'your invoice for $' || to_char(new.total_cents / 100.0, 'FM999,999,990.00') || ' is ready to pay in your portal.',
      'invoice:' || new.id);
  end if;
  if new.status = 'paid' and old.status is distinct from 'paid' then
    select coalesce(sum(amount_cents), 0) into v_paid from public.payments where invoice_id = new.id;
    if v_paid < new.total_cents then
      insert into public.payments (company_id, invoice_id, amount_cents, method)
      values (new.company_id, new.id, (new.total_cents - v_paid)::integer, 'other');
    end if;
    perform public.queue_notification(new.customer_id, 'payment_receipt', 'Payment received',
      'we received your payment of $' || to_char(new.total_cents / 100.0, 'FM999,999,990.00') || '. Thank you!',
      'receipt:' || new.id);
  end if;
  return new;
end $$;
create trigger invoices_after_change after update on public.invoices
  for each row execute function public.invoice_after_change();

create function public.record_card_payment(
  p_invoice uuid, p_amount integer, p_session text, p_secret text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare i public.invoices%rowtype;
begin
  if not exists (
    select 1 from public.app_secrets
    where name = 'invoice_paid'
      and value_hash = encode(extensions.digest(coalesce(p_secret, ''), 'sha256'), 'hex')
  ) then
    raise exception 'not allowed';
  end if;
  select * into i from public.invoices
   where id = p_invoice
     and (customer_id in (select public.portal_customer_ids())
          or (company_id = (select public.auth_company_id()) and (select public.is_staff())));
  if not found or coalesce(p_session, '') = '' or p_amount <= 0 then return false; end if;
  insert into public.payments (company_id, invoice_id, amount_cents, method, stripe_session_id)
  values (i.company_id, i.id, p_amount, 'card', p_session)
  on conflict (stripe_session_id) do nothing;
  return found;
end $$;

-- Tomorrow's visits and invoices that are past due.
create function public.queue_reminders()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_company uuid := (select public.auth_company_id());
  v_made integer := 0;
begin
  if not (select public.is_staff()) then raise exception 'not allowed'; end if;
  for r in
    select j.* from public.jobs j
    where j.company_id = v_company and j.status = 'scheduled'
      and j.scheduled_at between now() and now() + interval '36 hours'
  loop
    if public.queue_notification(r.customer_id, 'visit_reminder', 'Reminder: your visit',
         'a reminder that "' || r.title || '" is on ' || public.local_time_text(v_company, r.scheduled_at) || '.',
         'reminder:' || r.id || ':' || extract(epoch from r.scheduled_at)::bigint) then
      v_made := v_made + 1;
    end if;
  end loop;
  for r in
    select i.* from public.invoices i
    where i.company_id = v_company and i.status = 'sent' and i.due_date < current_date
  loop
    if public.queue_notification(r.customer_id, 'payment_reminder', 'Payment reminder',
         'your invoice was due on ' || to_char(r.due_date, 'Mon FMDD') || '. You can pay it in your portal.',
         'overdue:' || r.id || ':' || to_char(current_date, 'IYYY-IW')) then
      v_made := v_made + 1;
    end if;
  end loop;
  return v_made;
end $$;

-- ------------------------------------------------------------ online booking
-- The only things a visitor without an account can reach.
create function public.booking_page(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'name', c.name, 'brand_color', c.brand_color, 'logo_url', c.logo_url,
    'phone', c.phone,
    'services', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by s.name)
                            from public.services s where s.company_id = c.id and s.active), '[]'::jsonb))
  from public.companies c
  where c.slug = p_slug and c.booking_enabled
$$;

create function public.book_service(
  p_slug text, p_name text, p_email text, p_phone text, p_address text,
  p_description text, p_service uuid default null, p_date date default null,
  p_window text default 'any')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid; v_customer uuid; v_location uuid; v_request uuid;
  v_name text := trim(coalesce(p_name, ''));
  v_email text := lower(trim(coalesce(p_email, '')));
  v_address text := trim(coalesce(p_address, ''));
begin
  select id into v_company from public.companies
   where slug = p_slug and booking_enabled for update;
  if not found then raise exception 'booking is not available'; end if;
  if char_length(v_name) not between 2 and 120 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
     or char_length(v_email) > 160 or char_length(v_address) not between 5 and 200
     or char_length(coalesce(p_phone, '')) > 40 then
    raise exception 'check the form';
  end if;
  if (select count(*) from public.service_requests
       where company_id = v_company and source = 'online' and created_at > now() - interval '1 hour') >= 20
     or (select count(*) from public.service_requests r join public.customers c on c.id = r.customer_id
          where r.company_id = v_company and r.source = 'online' and c.email = v_email
            and r.created_at > now() - interval '1 day') >= 3 then
    raise exception 'too many requests, please call us';
  end if;
  -- Always a new record: a stranger must not be able to add to an existing customer.
  insert into public.customers (company_id, name, email, phone, tags)
  values (v_company, v_name, v_email, nullif(trim(p_phone), ''), '{Online booking}')
  returning id into v_customer;
  insert into public.locations (company_id, customer_id, address)
  values (v_company, v_customer, v_address) returning id into v_location;
  insert into public.service_requests (company_id, customer_id, location_id, service_id,
                                       description, preferred_date, preferred_window, source)
  values (v_company, v_customer, v_location,
          (select id from public.services where id = p_service and company_id = v_company and active),
          trim(p_description), p_date, p_window, 'online')
  returning id into v_request;
  return v_request;
end $$;

-- ------------------------------------------------------------- live positions
create table public.tech_positions (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  updated_at timestamptz not null default now()
);
alter table public.tech_positions enable row level security;
create policy tech_positions_read on public.tech_positions for select to authenticated
  using (company_id = (select public.auth_company_id())
         and ((select public.is_staff()) or profile_id = (select auth.uid())));
create policy tech_positions_insert on public.tech_positions for insert to authenticated
  with check (profile_id = (select auth.uid()) and company_id = (select public.auth_company_id()));
create policy tech_positions_update on public.tech_positions for update to authenticated
  using (profile_id = (select auth.uid()))
  with check (profile_id = (select auth.uid()) and company_id = (select public.auth_company_id()));
-- Turning sharing off removes the position.
create policy tech_positions_delete on public.tech_positions for delete to authenticated
  using (profile_id = (select auth.uid()));
grant select, insert, update, delete on public.tech_positions to authenticated;

-- ------------------------------------------------------------------ privileges
-- New functions are executable by everyone by default: close that first.
revoke all on function
  public.move_stock(), public.can_work_job(uuid), public.add_job_part(uuid, uuid, integer),
  public.remove_job_part(uuid), public.generate_plan_jobs(integer),
  public.queue_notification(uuid, text, text, text, text), public.local_time_text(uuid, timestamptz),
  public.notify_job(), public.notify_step(), public.notify_quote(), public.check_payment(),
  public.apply_payment(), public.invoice_after_change(),
  public.record_card_payment(uuid, integer, text, text), public.queue_reminders(),
  public.booking_page(text),
  public.book_service(text, text, text, text, text, text, uuid, date, text)
  from public, anon, authenticated;

grant execute on function
  public.add_job_part(uuid, uuid, integer), public.remove_job_part(uuid),
  public.generate_plan_jobs(integer), public.record_card_payment(uuid, integer, text, text),
  public.queue_reminders()
  to authenticated;
grant execute on function
  public.booking_page(text),
  public.book_service(text, text, text, text, text, text, uuid, date, text)
  to anon, authenticated;
