-- Invites: owners invite technicians/dispatchers, staff invite customers to the
-- portal. The link token is random and only its SHA-256 hash is stored, so a
-- database leak does not expose working links.

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  kind text not null check (kind in ('staff', 'customer')),
  role public.user_role,
  customer_id uuid references public.customers (id) on delete cascade,
  token_hash text not null unique,
  created_by uuid references public.profiles (id) on delete set null,
  expires_at timestamptz not null default now() + interval '7 days',
  used_at timestamptz,
  created_at timestamptz not null default now(),
  check (
    (kind = 'staff' and role in ('technician', 'dispatcher') and customer_id is null)
    or (kind = 'customer' and role is null and customer_id is not null)
  )
);
create index invites_company_idx on public.invites (company_id);

alter table public.invites enable row level security;

create policy invites_select on public.invites for select to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.is_staff()));

create policy invites_insert on public.invites for insert to authenticated
  with check (
    company_id = (select public.auth_company_id())
    and created_by = (select auth.uid())
    and (
      (kind = 'customer' and (select public.is_staff()))
      or (kind = 'staff' and (select public.auth_role()) = 'owner')
    )
  );

create policy invites_delete on public.invites for delete to authenticated
  using (company_id = (select public.auth_company_id())
         and (select public.is_staff()) and used_at is null);

grant select, insert, delete on public.invites to authenticated;

-- Redeems an invite for the signed-in user. Returns 'staff' or 'customer'.
create function public.accept_invite(p_token text, p_full_name text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_invite public.invites%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  select * into v_invite from public.invites
  where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and used_at is null and expires_at > now()
  for update;

  if not found then
    raise exception 'invalid or expired invite';
  end if;

  if exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'this account already belongs to a company';
  end if;

  if v_invite.kind = 'staff' then
    insert into public.profiles (id, company_id, role, full_name)
    values (v_uid, v_invite.company_id, v_invite.role, nullif(trim(p_full_name), ''));
  else
    update public.customers
       set user_id = v_uid
     where id = v_invite.customer_id
       and company_id = v_invite.company_id
       and user_id is null;
    if not found then
      raise exception 'this customer is already linked to an account';
    end if;
  end if;

  update public.invites set used_at = now() where id = v_invite.id;
  return v_invite.kind;
end $$;

revoke all on function public.accept_invite(text, text) from public, anon;
grant execute on function public.accept_invite(text, text) to authenticated;

-- Lets a signed-in user without a company check whether they are a portal customer.
create function public.is_portal_customer()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.customers where user_id = (select auth.uid())) $$;

revoke all on function public.is_portal_customer() from public, anon;
grant execute on function public.is_portal_customer() to authenticated;

-- Portal customers can see the addresses of their own locations.
create policy locations_portal_read on public.locations for select to authenticated
  using (customer_id in (select public.portal_customer_ids()));
