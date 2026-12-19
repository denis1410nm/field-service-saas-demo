-- Field Service Lite: initial schema, multi-tenant with row level security.
-- Every business table carries company_id; policies compare it with the
-- signed-in user's company, so one company can never read another's data.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- enums
create type public.user_role as enum ('owner', 'dispatcher', 'technician');
create type public.job_status as enum
  ('new', 'scheduled', 'in_progress', 'completed', 'cancelled');
create type public.invoice_status as enum ('draft', 'sent', 'paid', 'void');
create type public.step_kind as enum
  ('on_the_way', 'arrived', 'started', 'finished');

-- --------------------------------------------------------------- tenants
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  role public.user_role not null default 'technician',
  full_name text,
  created_at timestamptz not null default now()
);
create index profiles_company_idx on public.profiles (company_id);

-- Helpers used by policies. SECURITY DEFINER so they can read profiles
-- without recursing into the profiles policies.
create function public.auth_company_id()
returns uuid language sql stable security definer set search_path = ''
as $$ select company_id from public.profiles where id = (select auth.uid()) $$;

create function public.auth_role()
returns public.user_role language sql stable security definer set search_path = ''
as $$ select role from public.profiles where id = (select auth.uid()) $$;

create function public.is_staff()
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select role in ('owner', 'dispatcher')
       from public.profiles where id = (select auth.uid())),
    false)
$$;

revoke all on function public.auth_company_id() from public, anon;
revoke all on function public.auth_role() from public, anon;
revoke all on function public.is_staff() from public, anon;
grant execute on function public.auth_company_id() to authenticated;
grant execute on function public.auth_role() to authenticated;
grant execute on function public.is_staff() to authenticated;

-- Sign-up bootstrap: the first user creates a company and becomes its owner.
create function public.create_company(p_name text, p_full_name text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_company uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'not authenticated';
  end if;
  if exists (select 1 from public.profiles where id = (select auth.uid())) then
    raise exception 'user already belongs to a company';
  end if;
  insert into public.companies (name) values (p_name) returning id into v_company;
  insert into public.profiles (id, company_id, role, full_name)
    values ((select auth.uid()), v_company, 'owner', p_full_name);
  return v_company;
end $$;

revoke all on function public.create_company(text, text) from public, anon;
grant execute on function public.create_company(text, text) to authenticated;

-- ------------------------------------------------------------- business
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null, -- portal login
  name text not null,
  email text,
  phone text,
  created_at timestamptz not null default now()
);
create index customers_company_idx on public.customers (company_id);

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  label text,
  address text not null,
  -- Gate codes etc. Shown to a technician only while a job is active (see view).
  access_notes text,
  created_at timestamptz not null default now()
);
create index locations_company_idx on public.locations (company_id);
create index locations_customer_idx on public.locations (customer_id);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  default_price_cents integer not null default 0 check (default_price_cents >= 0),
  checklist jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index services_company_idx on public.services (company_id);

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete restrict,
  location_id uuid not null references public.locations (id) on delete restrict,
  service_id uuid references public.services (id) on delete set null,
  assigned_to uuid references public.profiles (id) on delete set null,
  status public.job_status not null default 'new',
  scheduled_at timestamptz,
  title text not null,
  description text,
  checklist_state jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index jobs_company_idx on public.jobs (company_id);
create index jobs_assigned_idx on public.jobs (assigned_to, scheduled_at);
create index jobs_customer_idx on public.jobs (customer_id);

create table public.job_steps (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  kind public.step_kind not null,
  at timestamptz not null default now(),
  by_user uuid references public.profiles (id) on delete set null,
  unique (job_id, kind)
);
create index job_steps_job_idx on public.job_steps (job_id);

create table public.job_notes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  author uuid references public.profiles (id) on delete set null,
  body text not null,
  created_at timestamptz not null default now()
);
create index job_notes_job_idx on public.job_notes (job_id);

create table public.job_photos (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  storage_path text not null, -- path inside the private "job-photos" bucket
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index job_photos_job_idx on public.job_photos (job_id);

create table public.parts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  sku text,
  unit_price_cents integer not null default 0 check (unit_price_cents >= 0),
  stock integer not null default 0,
  low_stock_threshold integer not null default 0,
  created_at timestamptz not null default now()
);
create index parts_company_idx on public.parts (company_id);

create table public.job_parts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  part_id uuid not null references public.parts (id) on delete restrict,
  quantity integer not null check (quantity > 0),
  unit_price_cents integer not null check (unit_price_cents >= 0)
);
create index job_parts_job_idx on public.job_parts (job_id);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid references public.jobs (id) on delete set null,
  customer_id uuid not null references public.customers (id) on delete restrict,
  status public.invoice_status not null default 'draft',
  total_cents integer not null default 0 check (total_cents >= 0),
  stripe_session_id text unique,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index invoices_company_idx on public.invoices (company_id);
create index invoices_customer_idx on public.invoices (customer_id);

create table public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  description text not null,
  quantity integer not null default 1 check (quantity > 0),
  unit_price_cents integer not null check (unit_price_cents >= 0)
);
create index invoice_items_invoice_idx on public.invoice_items (invoice_id);

-- keep jobs.updated_at fresh
create function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
create trigger jobs_touch before update on public.jobs
  for each row execute function public.touch_updated_at();

-- ------------------------------------------------------------------ RLS
alter table public.companies enable row level security;
alter table public.profiles enable row level security;
alter table public.customers enable row level security;
alter table public.locations enable row level security;
alter table public.services enable row level security;
alter table public.jobs enable row level security;
alter table public.job_steps enable row level security;
alter table public.job_notes enable row level security;
alter table public.job_photos enable row level security;
alter table public.parts enable row level security;
alter table public.job_parts enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;

-- companies / profiles
create policy companies_select on public.companies for select to authenticated
  using (id = (select public.auth_company_id()));
create policy companies_update on public.companies for update to authenticated
  using (id = (select public.auth_company_id()) and (select public.auth_role()) = 'owner')
  with check (id = (select public.auth_company_id()));

create policy profiles_select on public.profiles for select to authenticated
  using (company_id = (select public.auth_company_id()));
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid())
              and company_id = (select public.auth_company_id())
              and role = (select public.auth_role())); -- cannot promote yourself

-- staff-managed tables: staff full access inside company, technicians read
create policy customers_staff_all on public.customers for all to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.is_staff()))
  with check (company_id = (select public.auth_company_id()) and (select public.is_staff()));
create policy customers_tech_read on public.customers for select to authenticated
  using (company_id = (select public.auth_company_id())
         and exists (select 1 from public.jobs j
                     where j.customer_id = customers.id
                       and j.assigned_to = (select auth.uid())));
create policy customers_portal_read on public.customers for select to authenticated
  using (user_id = (select auth.uid()));

create policy locations_staff_all on public.locations for all to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.is_staff()))
  with check (company_id = (select public.auth_company_id()) and (select public.is_staff()));
-- Technician sees a location (incl. access notes) only for a job that is active.
create policy locations_tech_read on public.locations for select to authenticated
  using (company_id = (select public.auth_company_id())
         and exists (select 1 from public.jobs j
                     where j.location_id = locations.id
                       and j.assigned_to = (select auth.uid())
                       and j.status in ('scheduled', 'in_progress')));

create policy services_staff_all on public.services for all to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.is_staff()))
  with check (company_id = (select public.auth_company_id()) and (select public.is_staff()));
create policy services_member_read on public.services for select to authenticated
  using (company_id = (select public.auth_company_id()));

create policy parts_staff_all on public.parts for all to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.is_staff()))
  with check (company_id = (select public.auth_company_id()) and (select public.is_staff()));
create policy parts_member_read on public.parts for select to authenticated
  using (company_id = (select public.auth_company_id()));

-- jobs
create policy jobs_staff_all on public.jobs for all to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.is_staff()))
  with check (company_id = (select public.auth_company_id()) and (select public.is_staff()));
create policy jobs_tech_read on public.jobs for select to authenticated
  using (company_id = (select public.auth_company_id())
         and assigned_to = (select auth.uid()));
create policy jobs_tech_update on public.jobs for update to authenticated
  using (company_id = (select public.auth_company_id())
         and assigned_to = (select auth.uid()))
  with check (company_id = (select public.auth_company_id())
              and assigned_to = (select auth.uid()));
create policy jobs_portal_read on public.jobs for select to authenticated
  using (exists (select 1 from public.customers c
                 where c.id = jobs.customer_id and c.user_id = (select auth.uid())));

-- job children: staff all; assigned technician read + insert
create policy job_steps_staff_all on public.job_steps for all to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.is_staff()))
  with check (company_id = (select public.auth_company_id()) and (select public.is_staff()));
create policy job_steps_tech on public.job_steps for select to authenticated
  using (company_id = (select public.auth_company_id())
         and exists (select 1 from public.jobs j where j.id = job_steps.job_id
                     and j.assigned_to = (select auth.uid())));
create policy job_steps_tech_insert on public.job_steps for insert to authenticated
  with check (company_id = (select public.auth_company_id())
              and by_user = (select auth.uid())
              and exists (select 1 from public.jobs j where j.id = job_steps.job_id
                          and j.assigned_to = (select auth.uid())));

create policy job_notes_staff_all on public.job_notes for all to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.is_staff()))
  with check (company_id = (select public.auth_company_id()) and (select public.is_staff()));
create policy job_notes_tech on public.job_notes for select to authenticated
  using (company_id = (select public.auth_company_id())
         and exists (select 1 from public.jobs j where j.id = job_notes.job_id
                     and j.assigned_to = (select auth.uid())));
create policy job_notes_tech_insert on public.job_notes for insert to authenticated
  with check (company_id = (select public.auth_company_id())
              and author = (select auth.uid())
              and exists (select 1 from public.jobs j where j.id = job_notes.job_id
                          and j.assigned_to = (select auth.uid())));

create policy job_photos_staff_all on public.job_photos for all to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.is_staff()))
  with check (company_id = (select public.auth_company_id()) and (select public.is_staff()));
create policy job_photos_tech on public.job_photos for select to authenticated
  using (company_id = (select public.auth_company_id())
         and exists (select 1 from public.jobs j where j.id = job_photos.job_id
                     and j.assigned_to = (select auth.uid())));
create policy job_photos_tech_insert on public.job_photos for insert to authenticated
  with check (company_id = (select public.auth_company_id())
              and uploaded_by = (select auth.uid())
              and exists (select 1 from public.jobs j where j.id = job_photos.job_id
                          and j.assigned_to = (select auth.uid())));

create policy job_parts_staff_all on public.job_parts for all to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.is_staff()))
  with check (company_id = (select public.auth_company_id()) and (select public.is_staff()));
create policy job_parts_tech on public.job_parts for select to authenticated
  using (company_id = (select public.auth_company_id())
         and exists (select 1 from public.jobs j where j.id = job_parts.job_id
                     and j.assigned_to = (select auth.uid())));
create policy job_parts_tech_insert on public.job_parts for insert to authenticated
  with check (company_id = (select public.auth_company_id())
              and exists (select 1 from public.jobs j where j.id = job_parts.job_id
                          and j.assigned_to = (select auth.uid())));

-- invoices: staff only, plus the customer's own portal read
create policy invoices_staff_all on public.invoices for all to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.is_staff()))
  with check (company_id = (select public.auth_company_id()) and (select public.is_staff()));
create policy invoices_portal_read on public.invoices for select to authenticated
  using (exists (select 1 from public.customers c
                 where c.id = invoices.customer_id and c.user_id = (select auth.uid())));

create policy invoice_items_staff_all on public.invoice_items for all to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.is_staff()))
  with check (company_id = (select public.auth_company_id()) and (select public.is_staff()));
create policy invoice_items_portal_read on public.invoice_items for select to authenticated
  using (exists (select 1 from public.invoices i
                 join public.customers c on c.id = i.customer_id
                 where i.id = invoice_items.invoice_id
                   and c.user_id = (select auth.uid())));

-- ------------------------------------------------------- table privileges
-- "Grant API access to new tables automatically" is off, so grant explicitly.
-- RLS above still decides which rows each user can touch.
grant select, update on public.companies to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on
  public.customers, public.locations, public.services, public.jobs,
  public.job_steps, public.job_notes, public.job_photos, public.parts,
  public.job_parts, public.invoices, public.invoice_items
  to authenticated;

-- ------------------------------------------------------ private storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('job-photos', 'job-photos', false, 8388608,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

-- Files live under "<company_id>/<job_id>/<file>"; first folder = company.
create policy job_photos_storage_select on storage.objects for select to authenticated
  using (bucket_id = 'job-photos'
         and (storage.foldername(name))[1] = (select public.auth_company_id())::text);
create policy job_photos_storage_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'job-photos'
              and (storage.foldername(name))[1] = (select public.auth_company_id())::text);
