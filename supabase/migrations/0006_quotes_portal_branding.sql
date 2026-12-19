-- 0006: job duration, customer tags, company branding, service requests,
-- quotes with customer approval, and a secret-gated "mark invoice paid".

-- ---------------------------------------------------------------- jobs, customers
alter table public.jobs
  add column duration_minutes integer not null default 60
  check (duration_minutes between 15 and 720);

alter table public.customers
  add column tags text[] not null default '{}';

-- ------------------------------------------------------------------- branding
alter table public.companies
  add column brand_color text not null default '#047857'
    check (brand_color ~ '^#[0-9a-fA-F]{6}$'),
  add column logo_url text,
  add column phone text,
  add column email text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy logos_read on storage.objects for select to authenticated
  using (bucket_id = 'logos');
create policy logos_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'logos'
              and (storage.foldername(name))[1] = (select public.auth_company_id())::text
              and (select public.auth_role()) = 'owner');
create policy logos_owner_update on storage.objects for update to authenticated
  using (bucket_id = 'logos'
         and (storage.foldername(name))[1] = (select public.auth_company_id())::text
         and (select public.auth_role()) = 'owner')
  with check (bucket_id = 'logos'
              and (storage.foldername(name))[1] = (select public.auth_company_id())::text
              and (select public.auth_role()) = 'owner');
create policy logos_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'logos'
         and (storage.foldername(name))[1] = (select public.auth_company_id())::text
         and (select public.auth_role()) = 'owner');

-- A portal customer has no company profile; this gives them only the public
-- branding of their own company.
create function public.portal_company()
returns table (name text, brand_color text, logo_url text, phone text, email text)
language sql stable security definer set search_path = ''
as $$
  select c.name, c.brand_color, c.logo_url, c.phone, c.email
  from public.companies c
  where c.id in (select company_id from public.customers
                 where user_id = (select auth.uid()))
  limit 1
$$;

revoke all on function public.portal_company() from public, anon;
grant execute on function public.portal_company() to authenticated;

-- ------------------------------------------------------------- service requests
create table public.service_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  location_id uuid references public.locations (id) on delete set null,
  service_id uuid references public.services (id) on delete set null,
  job_id uuid references public.jobs (id) on delete set null,
  description text not null check (char_length(description) between 3 and 2000),
  preferred_date date,
  preferred_window text not null default 'any' check (preferred_window in ('any', 'morning', 'afternoon')),
  status text not null default 'new' check (status in ('new', 'quoted', 'scheduled', 'declined')),
  created_at timestamptz not null default now()
);
create index service_requests_company_idx on public.service_requests (company_id);
create index service_requests_customer_idx on public.service_requests (customer_id);

alter table public.service_requests enable row level security;

create policy requests_staff_all on public.service_requests for all to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.is_staff()))
  with check (company_id = (select public.auth_company_id()) and (select public.is_staff()));
create policy requests_portal_read on public.service_requests for select to authenticated
  using (customer_id in (select public.portal_customer_ids()));
create policy requests_portal_insert on public.service_requests for insert to authenticated
  with check (
    status = 'new'
    and customer_id in (select public.portal_customer_ids())
    and company_id = (select c.company_id from public.customers c where c.id = customer_id)
  );

grant select, insert, update, delete on public.service_requests to authenticated;

-- ------------------------------------------------------------------------ quotes
create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  location_id uuid references public.locations (id) on delete set null,
  request_id uuid references public.service_requests (id) on delete set null,
  job_id uuid references public.jobs (id) on delete set null,
  number bigint generated by default as identity (start with 1001),
  title text not null check (char_length(title) between 2 and 160),
  intro text,
  terms text,
  tax_bps integer not null default 0 check (tax_bps between 0 and 3000),
  status text not null default 'draft'
    check (status in ('draft', 'sent', 'approved', 'declined', 'changes_requested')),
  valid_until date,
  sent_at timestamptz,
  responded_at timestamptz,
  signature_name text,
  customer_message text,
  total_cents integer not null default 0 check (total_cents >= 0),
  created_at timestamptz not null default now()
);
create index quotes_company_idx on public.quotes (company_id);
create index quotes_customer_idx on public.quotes (customer_id);

create table public.quote_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  quote_id uuid not null references public.quotes (id) on delete cascade,
  description text not null check (char_length(description) between 1 and 300),
  quantity integer not null default 1 check (quantity between 1 and 1000),
  unit_price_cents integer not null check (unit_price_cents >= 0),
  optional boolean not null default false,
  selected boolean not null default true,
  position integer not null default 0
);
create index quote_items_quote_idx on public.quote_items (quote_id);

alter table public.quotes enable row level security;
alter table public.quote_items enable row level security;

create policy quotes_staff_all on public.quotes for all to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.is_staff()))
  with check (company_id = (select public.auth_company_id()) and (select public.is_staff()));
create policy quotes_portal_read on public.quotes for select to authenticated
  using (customer_id in (select public.portal_customer_ids()) and status <> 'draft');

create policy quote_items_staff_all on public.quote_items for all to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.is_staff()))
  with check (company_id = (select public.auth_company_id()) and (select public.is_staff()));
create policy quote_items_portal_read on public.quote_items for select to authenticated
  using (exists (
    select 1 from public.quotes q
    where q.id = quote_items.quote_id
      and q.customer_id in (select public.portal_customer_ids())
      and q.status <> 'draft'));

grant select, insert, update, delete on public.quotes, public.quote_items to authenticated;

-- The customer answers a quote through this function only; they get no table
-- write access. Totals are recomputed here, never taken from the browser.
create function public.respond_to_quote(
  p_quote uuid, p_action text, p_selected uuid[] default '{}',
  p_signature text default null, p_message text default null)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  q public.quotes%rowtype;
  v_sub bigint;
  v_tax bigint;
begin
  select * into q from public.quotes
  where id = p_quote
    and customer_id in (select public.portal_customer_ids())
    and status in ('sent', 'changes_requested')
  for update;
  if not found then
    raise exception 'quote not available';
  end if;

  if p_action = 'approve' then
    if coalesce(length(trim(p_signature)), 0) < 2 then
      raise exception 'signature required';
    end if;
    update public.quote_items
       set selected = (not optional) or (id = any(coalesce(p_selected, '{}')))
     where quote_id = q.id;
    select coalesce(sum(quantity::bigint * unit_price_cents), 0) into v_sub
      from public.quote_items where quote_id = q.id and selected;
    v_tax := round(v_sub * q.tax_bps / 10000.0);
    update public.quotes
       set status = 'approved', signature_name = trim(p_signature),
           responded_at = now(), total_cents = (v_sub + v_tax)::integer
     where id = q.id;
    return 'approved';
  elsif p_action = 'decline' then
    update public.quotes
       set status = 'declined', customer_message = nullif(trim(p_message), ''),
           responded_at = now()
     where id = q.id;
    return 'declined';
  elsif p_action = 'changes' then
    if coalesce(length(trim(p_message)), 0) < 3 then
      raise exception 'message required';
    end if;
    update public.quotes
       set status = 'changes_requested', customer_message = trim(p_message),
           responded_at = now()
     where id = q.id;
    return 'changes_requested';
  end if;

  raise exception 'unknown action';
end $$;

revoke all on function public.respond_to_quote(uuid, text, uuid[], text, text) from public, anon;
grant execute on function public.respond_to_quote(uuid, text, uuid[], text, text) to authenticated;

-- ------------------------------------------- portal card payment confirmation
-- Customers cannot update invoices. After the server verifies a Stripe Checkout
-- Session, it calls this function with a secret only the server knows. The
-- database stores just the SHA-256 hash of that secret.
create table public.app_secrets (
  name text primary key,
  value_hash text not null
);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;

insert into public.app_secrets (name, value_hash)
values ('invoice_paid', 'c7a040768df995dec221dd9adf639a4fde6b43e9227da8532df9fbf6abbebef4')
on conflict (name) do update set value_hash = excluded.value_hash;

create function public.mark_invoice_paid(p_invoice uuid, p_secret text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  v_ok boolean;
begin
  select exists (
    select 1 from public.app_secrets
    where name = 'invoice_paid'
      and value_hash = encode(extensions.digest(coalesce(p_secret, ''), 'sha256'), 'hex')
  ) into v_ok;
  if not v_ok then
    raise exception 'not allowed';
  end if;

  -- Only the invoice's own customer, or staff of its company, may trigger it.
  update public.invoices i
     set status = 'paid', paid_at = now()
   where i.id = p_invoice
     and i.status = 'sent'
     and (i.customer_id in (select public.portal_customer_ids())
          or (i.company_id = (select public.auth_company_id()) and (select public.is_staff())));
  return found;
end $$;

revoke all on function public.mark_invoice_paid(uuid, text) from public, anon;
grant execute on function public.mark_invoice_paid(uuid, text) to authenticated;
