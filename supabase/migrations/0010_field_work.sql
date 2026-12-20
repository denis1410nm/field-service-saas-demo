-- 0010: quote packages, customer equipment, job photos and signature shared
-- with the customer, custom job forms, working hours and time off, AI usage.
-- Additive: the previous app version keeps working.

-- ------------------------------------------------- Good / Better / Best quotes
alter table public.quotes add column chosen_tier text check (chosen_tier in ('good', 'better', 'best'));
alter table public.quote_items add column tier text check (tier in ('good', 'better', 'best'));

-- Same function with one more optional argument: the package the customer took.
drop function public.respond_to_quote(uuid, text, uuid[], text, text);
create function public.respond_to_quote(
  p_quote uuid, p_action text, p_selected uuid[] default '{}',
  p_signature text default null, p_message text default null, p_tier text default null)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  q public.quotes%rowtype;
  v_sub bigint;
  v_tax bigint;
  v_tiered boolean;
begin
  select * into q from public.quotes
  where id = p_quote
    and customer_id in (select public.portal_customer_ids())
    and status in ('sent', 'changes_requested')
  for update;
  if not found then raise exception 'quote not available'; end if;

  if p_action = 'approve' then
    if coalesce(length(trim(p_signature)), 0) < 2 then raise exception 'signature required'; end if;
    select exists (select 1 from public.quote_items where quote_id = q.id and tier is not null) into v_tiered;
    if v_tiered and not exists (select 1 from public.quote_items where quote_id = q.id and tier = p_tier) then
      raise exception 'choose a package';
    end if;
    update public.quote_items
       set selected = (tier is null or tier = p_tier)
                      and ((not optional) or (id = any(coalesce(p_selected, '{}'))))
     where quote_id = q.id;
    select coalesce(sum(quantity::bigint * unit_price_cents), 0) into v_sub
      from public.quote_items where quote_id = q.id and selected;
    v_tax := round(v_sub * q.tax_bps / 10000.0);
    update public.quotes
       set status = 'approved', signature_name = trim(p_signature), responded_at = now(),
           total_cents = (v_sub + v_tax)::integer, chosen_tier = case when v_tiered then p_tier end
     where id = q.id;
    return 'approved';
  elsif p_action = 'decline' then
    update public.quotes set status = 'declined', customer_message = nullif(trim(p_message), ''),
           responded_at = now() where id = q.id;
    return 'declined';
  elsif p_action = 'changes' then
    if coalesce(length(trim(p_message)), 0) < 3 then raise exception 'message required'; end if;
    update public.quotes set status = 'changes_requested', customer_message = trim(p_message),
           responded_at = now() where id = q.id;
    return 'changes_requested';
  end if;
  raise exception 'unknown action';
end $$;
revoke all on function public.respond_to_quote(uuid, text, uuid[], text, text, text) from public, anon;
grant execute on function public.respond_to_quote(uuid, text, uuid[], text, text, text) to authenticated;

-- ------------------------------------------------------------------- equipment
create table public.equipment (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  location_id uuid references public.locations (id) on delete set null,
  kind text not null check (char_length(kind) between 2 and 60),
  brand text check (char_length(brand) <= 80),
  model text check (char_length(model) <= 80),
  serial text check (char_length(serial) <= 80),
  installed_on date,
  warranty_until date,
  notes text check (char_length(notes) <= 500),
  created_at timestamptz not null default now()
);
create index equipment_customer_idx on public.equipment (customer_id);
alter table public.equipment enable row level security;
create policy equipment_staff on public.equipment for all to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.is_staff()))
  with check (company_id = (select public.auth_company_id()) and (select public.is_staff())
              and customer_id in (select id from public.customers
                                  where company_id = (select public.auth_company_id())));
create policy equipment_tech on public.equipment for select to authenticated
  using (company_id = (select public.auth_company_id())
         and customer_id in (select public.tech_customer_ids()));
create policy equipment_portal on public.equipment for select to authenticated
  using (customer_id in (select public.portal_customer_ids()));
grant select, insert, update, delete on public.equipment to authenticated;
alter table public.jobs add column equipment_id uuid references public.equipment (id) on delete set null;

-- ------------------------------------------------ photos, signature and report
alter table public.job_photos
  add column kind text not null default 'other' check (kind in ('before', 'after', 'other'));

create table public.job_signatures (
  job_id uuid primary key references public.jobs (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  signer_name text not null check (char_length(signer_name) between 2 and 120),
  image text not null check (image like 'data:image/png;base64,%' and char_length(image) < 200000),
  signed_at timestamptz not null default now()
);
alter table public.job_signatures enable row level security;
create policy signatures_read on public.job_signatures for select to authenticated
  using (public.can_work_job(job_id)
         or job_id in (select id from public.jobs
                       where customer_id in (select public.portal_customer_ids())));
create policy signatures_insert on public.job_signatures for insert to authenticated
  with check (public.can_work_job(job_id) and company_id = (select public.auth_company_id()));
grant select, insert on public.job_signatures to authenticated;

-- The customer sees photos of their own finished visits, nothing else.
create function public.portal_finished_job_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select id from public.jobs
  where status = 'completed' and customer_id in (select public.portal_customer_ids())
$$;
revoke all on function public.portal_finished_job_ids() from public, anon;
grant execute on function public.portal_finished_job_ids() to authenticated;
create policy job_photos_portal on public.job_photos for select to authenticated
  using (job_id in (select public.portal_finished_job_ids()));
create policy job_photos_storage_portal on storage.objects for select to authenticated
  using (bucket_id = 'job-photos'
         and (storage.foldername(name))[2] in (select x::text from public.portal_finished_job_ids() x));

-- ---------------------------------------------------------------- custom forms
create table public.form_templates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  service_id uuid references public.services (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  -- [{"label": "...", "type": "text" | "number" | "check", "unit": "...", "required": true}]
  fields jsonb not null check (jsonb_typeof(fields) = 'array' and jsonb_array_length(fields) between 1 and 30),
  created_at timestamptz not null default now()
);
alter table public.form_templates enable row level security;
create policy templates_staff on public.form_templates for all to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.is_staff()))
  with check (company_id = (select public.auth_company_id()) and (select public.is_staff()));
grant select, insert, update, delete on public.form_templates to authenticated;

create table public.job_forms (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  template_id uuid references public.form_templates (id) on delete set null,
  name text not null,
  fields jsonb not null,
  answers jsonb not null default '{}'::jsonb check (char_length(answers::text) < 20000),
  completed_at timestamptz,
  unique (job_id, template_id)
);
alter table public.job_forms enable row level security;
create policy job_forms_read on public.job_forms for select to authenticated
  using (public.can_work_job(job_id) or job_id in (select public.portal_finished_job_ids()));
grant select on public.job_forms to authenticated;

-- A new job gets a copy of the forms of its service, so later edits to a
-- template never change what was filled in.
create function public.attach_job_forms()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.service_id is not null then
    insert into public.job_forms (company_id, job_id, template_id, name, fields)
    select new.company_id, new.id, t.id, t.name, t.fields
      from public.form_templates t
     where t.company_id = new.company_id and t.service_id = new.service_id
    on conflict (job_id, template_id) do nothing;
  end if;
  return new;
end $$;
create trigger jobs_forms after insert on public.jobs
  for each row execute function public.attach_job_forms();

-- Answers are keyed by the field's position. Required ones must be filled in
-- before the form counts as complete.
create function public.save_job_form(p_form uuid, p_answers jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  f public.job_forms%rowtype;
  v_missing integer;
begin
  select * into f from public.job_forms where id = p_form;
  if not found or not public.can_work_job(f.job_id) then raise exception 'not allowed'; end if;
  if jsonb_typeof(p_answers) <> 'object' then raise exception 'bad answers'; end if;
  select count(*) into v_missing
    from jsonb_array_elements(f.fields) with ordinality as x(field, n)
   where coalesce((x.field ->> 'required')::boolean, false)
     and coalesce(p_answers ->> (x.n - 1)::text, '') in ('', 'false');
  update public.job_forms
     set answers = p_answers, completed_at = case when v_missing = 0 then now() end
   where id = p_form;
  return v_missing = 0;
end $$;

-- ------------------------------------------------------ working hours, time off
create table public.work_hours (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  days smallint[] not null default '{1,2,3,4,5}' check (days <@ array[0,1,2,3,4,5,6]::smallint[]),
  day_start time not null default '08:00',
  day_end time not null default '17:00' check (day_end > day_start)
);
create table public.time_off (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on),
  reason text check (char_length(reason) <= 120)
);
alter table public.work_hours enable row level security;
alter table public.time_off enable row level security;
create policy work_hours_read on public.work_hours for select to authenticated
  using (company_id = (select public.auth_company_id()));
create policy work_hours_write on public.work_hours for all to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.is_staff()))
  with check (company_id = (select public.auth_company_id()) and (select public.is_staff())
              and profile_id in (select id from public.profiles
                                 where company_id = (select public.auth_company_id())));
create policy time_off_read on public.time_off for select to authenticated
  using (company_id = (select public.auth_company_id())
         and ((select public.is_staff()) or profile_id = (select auth.uid())));
create policy time_off_write on public.time_off for all to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.is_staff()))
  with check (company_id = (select public.auth_company_id()) and (select public.is_staff())
              and profile_id in (select id from public.profiles
                                 where company_id = (select public.auth_company_id())));
grant select, insert, update, delete on public.work_hours, public.time_off to authenticated;

-- -------------------------------------------------------------------- AI usage
-- Every draft costs money: a daily limit per company, counted in the database.
create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.ai_usage enable row level security;
create function public.claim_ai_draft()
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_company uuid := (select public.auth_company_id());
begin
  if not (select public.is_staff()) then raise exception 'not allowed'; end if;
  perform 1 from public.companies where id = v_company for update;
  if (select count(*) from public.ai_usage
       where company_id = v_company and created_at > now() - interval '1 day') >= 20 then
    return false;
  end if;
  insert into public.ai_usage (company_id) values (v_company);
  return true;
end $$;

revoke all on function public.attach_job_forms(), public.save_job_form(uuid, jsonb),
  public.claim_ai_draft() from public, anon, authenticated;
grant execute on function public.save_job_form(uuid, jsonb), public.claim_ai_draft() to authenticated;

-- The policies above call this helper, so signed-in users must be able to run it.
grant execute on function public.can_work_job(uuid) to authenticated;
