-- Split sensitive access notes (gate codes etc.) from the address.
-- A technician sees the address for any job assigned to them, but the access
-- notes only while that job is scheduled or in progress.

create table public.location_access (
  location_id uuid primary key references public.locations (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  notes text not null,
  updated_at timestamptz not null default now()
);
create index location_access_company_idx on public.location_access (company_id);

insert into public.location_access (location_id, company_id, notes)
select id, company_id, access_notes
from public.locations
where access_notes is not null and access_notes <> '';

alter table public.locations drop column access_notes;

-- Locations of any non-finished job assigned to the signed-in technician.
create function public.tech_location_ids()
returns setof uuid language sql stable security definer set search_path = ''
as $$
  select location_id from public.jobs
  where assigned_to = (select auth.uid())
    and status in ('new', 'scheduled', 'in_progress')
$$;

revoke all on function public.tech_location_ids() from public, anon;
grant execute on function public.tech_location_ids() to authenticated;

drop policy locations_tech_read on public.locations;
create policy locations_tech_read on public.locations for select to authenticated
  using (company_id = (select public.auth_company_id())
         and id in (select public.tech_location_ids()));

alter table public.location_access enable row level security;

create policy location_access_staff_all on public.location_access for all to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.is_staff()))
  with check (company_id = (select public.auth_company_id()) and (select public.is_staff()));

create policy location_access_tech_read on public.location_access for select to authenticated
  using (company_id = (select public.auth_company_id())
         and location_id in (select public.tech_active_location_ids()));

grant select, insert, update, delete on public.location_access to authenticated;
