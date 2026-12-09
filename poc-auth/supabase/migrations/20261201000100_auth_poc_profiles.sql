create table public.poc_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  role text not null check (role in ('admin_geral', 'restaurante', 'telecamp', 'polis')),
  scope_key text not null,
  status text not null default 'active' check (status in ('active', 'blocked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint poc_profile_role_scope_check check (
    (role = 'admin_geral' and scope_key = 'global') or
    (role = 'restaurante' and scope_key in ('leCafe', 'thiane', 'laranjaLima', 'villani')) or
    (role = 'telecamp' and scope_key = 'telecamp') or
    (role = 'polis' and scope_key = 'polis')
  )
);

alter table public.poc_profiles enable row level security;
revoke all on public.poc_profiles from anon, authenticated;
grant select on public.poc_profiles to authenticated;

create policy poc_profiles_read_self
  on public.poc_profiles
  for select
  to authenticated
  using (id = (select auth.uid()));

-- Deliberately no authenticated INSERT, UPDATE, or DELETE policy/grant.

create table public.poc_scope_records (
  id uuid primary key default gen_random_uuid(),
  scope_key text not null,
  record_value text not null
);

alter table public.poc_scope_records enable row level security;
revoke all on public.poc_scope_records from anon, authenticated;
grant select on public.poc_scope_records to authenticated;

create policy poc_scope_records_read_own_active_restaurant
  on public.poc_scope_records
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.poc_profiles p
      where p.id = (select auth.uid())
        and p.role = 'restaurante'
        and p.status = 'active'
        and p.scope_key = poc_scope_records.scope_key
    )
  );
