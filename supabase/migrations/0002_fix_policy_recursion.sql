-- Fix: customers <-> jobs policies referenced each other (infinite recursion).
-- Cross-table checks now go through SECURITY DEFINER helpers, which read the
-- other table without re-entering its row level security.

create function public.portal_customer_ids()
returns setof uuid language sql stable security definer set search_path = ''
as $$ select id from public.customers where user_id = (select auth.uid()) $$;

create function public.tech_customer_ids()
returns setof uuid language sql stable security definer set search_path = ''
as $$
  select customer_id from public.jobs
  where assigned_to = (select auth.uid())
$$;

create function public.tech_active_location_ids()
returns setof uuid language sql stable security definer set search_path = ''
as $$
  select location_id from public.jobs
  where assigned_to = (select auth.uid())
    and status in ('scheduled', 'in_progress')
$$;

revoke all on function public.portal_customer_ids() from public, anon;
revoke all on function public.tech_customer_ids() from public, anon;
revoke all on function public.tech_active_location_ids() from public, anon;
grant execute on function public.portal_customer_ids() to authenticated;
grant execute on function public.tech_customer_ids() to authenticated;
grant execute on function public.tech_active_location_ids() to authenticated;

drop policy customers_tech_read on public.customers;
create policy customers_tech_read on public.customers for select to authenticated
  using (company_id = (select public.auth_company_id())
         and id in (select public.tech_customer_ids()));

drop policy locations_tech_read on public.locations;
create policy locations_tech_read on public.locations for select to authenticated
  using (company_id = (select public.auth_company_id())
         and id in (select public.tech_active_location_ids()));

drop policy jobs_portal_read on public.jobs;
create policy jobs_portal_read on public.jobs for select to authenticated
  using (customer_id in (select public.portal_customer_ids()));

drop policy invoices_portal_read on public.invoices;
create policy invoices_portal_read on public.invoices for select to authenticated
  using (customer_id in (select public.portal_customer_ids()));

drop policy invoice_items_portal_read on public.invoice_items;
create policy invoice_items_portal_read on public.invoice_items for select to authenticated
  using (invoice_id in (
    select id from public.invoices
    where customer_id in (select public.portal_customer_ids())));
