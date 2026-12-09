create extension if not exists pgcrypto with schema extensions;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (length(btrim(full_name)) between 1 and 120),
  email text not null unique check (length(email) <= 254),
  role text not null check (role in ('admin_geral', 'restaurante', 'telecamp', 'polis')),
  scope_key text not null,
  status text not null default 'active' check (status in ('active', 'blocked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_role_scope_check check (
    (role = 'admin_geral' and scope_key = 'global') or
    (role = 'restaurante' and scope_key in ('leCafe', 'thiane', 'laranjaLima', 'villani')) or
    (role = 'telecamp' and scope_key = 'telecamp') or
    (role = 'polis' and scope_key = 'polis')
  )
);

create table public.cardapios (
  scope_key text primary key check (scope_key in ('leCafe', 'thiane', 'laranjaLima', 'villani')),
  format text not null check (format in ('pdf', 'text')),
  content jsonb,
  storage_path text,
  file_name text,
  published boolean not null default true,
  updated_at timestamptz not null default now(),
  constraint cardapios_format_fields_check check (
    (format = 'text' and content is not null and storage_path is null and file_name is null)
    or (format = 'pdf' and content is null and storage_path is not null and file_name is not null)
  ),
  constraint cardapios_storage_path_check check (
    storage_path is null or storage_path ~ ('^published/' || scope_key || '/[0-9a-f-]{36}\.pdf$')
  ),
  constraint cardapios_file_name_check check (
    file_name is null or (length(file_name) between 5 and 180
      and position('/' in file_name)=0 and position(chr(92) in file_name)=0)
  ),
  constraint cardapios_text_blocks_check check (
    content is null or (
      jsonb_typeof(content) = 'object' and
      content ? 'blocks' and jsonb_typeof(content->'blocks') = 'array' and
      jsonb_array_length(content->'blocks') between 1 and 300 and
      octet_length(content::text) <= 262144
    )
  )
);

create table public.cardapio_audit (
  id bigint generated always as identity primary key,
  scope_key text not null check (scope_key in ('leCafe', 'thiane', 'laranjaLima', 'villani')),
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null check (action in ('publish_pdf', 'publish_text', 'unpublish')),
  format text check (format in ('pdf', 'text')),
  created_at timestamptz not null default now()
);

create index profiles_scope_idx on public.profiles(scope_key);
create index profiles_role_status_idx on public.profiles(role, status);
create index cardapios_publication_idx on public.cardapios(published, updated_at desc);
create index cardapio_audit_scope_created_idx on public.cardapio_audit(scope_key, created_at desc);

create or replace function public.is_active_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin_geral'
      and p.scope_key = 'global' and p.status = 'active'
  );
$$;

create or replace function public.current_active_restaurant_scope()
returns text
language sql stable security definer
set search_path = ''
as $$
  select p.scope_key from public.profiles p
  where p.id = (select auth.uid()) and p.role = 'restaurante'
    and p.status = 'active'
    and p.scope_key in ('leCafe', 'thiane', 'laranjaLima', 'villani')
  limit 1;
$$;

revoke all on function public.is_active_admin() from public;
revoke all on function public.current_active_restaurant_scope() from public;
grant execute on function public.is_active_admin() to anon, authenticated, service_role;
grant execute on function public.current_active_restaurant_scope() to anon, authenticated, service_role;

alter table public.profiles enable row level security;
alter table public.cardapios enable row level security;
alter table public.cardapio_audit enable row level security;
revoke all on public.profiles, public.cardapios, public.cardapio_audit from anon, authenticated;
grant select on public.profiles to authenticated;
grant select on public.cardapios to anon, authenticated;

create policy profiles_read_self_or_admin on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_active_admin()));

create policy cardapios_public_read_published on public.cardapios
  for select to anon, authenticated
  using (published = true);

create policy cardapios_restaurant_read_own on public.cardapios
  for select to authenticated
  using (scope_key = (select public.current_active_restaurant_scope()));

create policy audit_admin_read on public.cardapio_audit
  for select to authenticated
  using ((select public.is_active_admin()));

revoke all on public.cardapio_audit from anon, authenticated;
grant select on public.cardapio_audit to authenticated;

create or replace function public.admin_update_profile(
  p_actor uuid, p_target uuid, p_full_name text, p_role text, p_scope_key text, p_status text
)
returns public.profiles
language plpgsql security definer
set search_path = ''
as $$
declare
  current_row public.profiles;
  updated_row public.profiles;
  active_admins integer;
begin
  if p_actor is null or p_target is null or p_actor = p_target then
    raise exception using errcode = '42501', message = 'self_update_denied';
  end if;
  perform pg_advisory_xact_lock(hashtext('cpqd_active_admin_guard'));
  perform 1 from public.profiles a where a.id=p_actor and a.role='admin_geral'
    and a.scope_key='global' and a.status='active' for share;
  if not found then
    raise exception using errcode = '42501', message = 'admin_required';
  end if;
  select * into current_row from public.profiles where id=p_target for update;
  if not found then raise exception using errcode = 'P0002', message = 'profile_not_found'; end if;
  if current_row.role='admin_geral' and current_row.scope_key='global' and current_row.status='active'
     and not (p_role='admin_geral' and p_scope_key='global' and p_status='active') then
    select count(*) into active_admins from public.profiles
      where role='admin_geral' and scope_key='global' and status='active';
    if active_admins <= 1 then
      raise exception using errcode='23514', message='last_active_admin';
    end if;
  end if;
  update public.profiles set full_name=p_full_name, role=p_role, scope_key=p_scope_key,
      status=p_status, updated_at=now()
    where id=p_target returning * into updated_row;
  return updated_row;
end;
$$;

revoke all on function public.admin_update_profile(uuid, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.admin_update_profile(uuid, uuid, text, text, text, text) to service_role;

create or replace function public.admin_create_profile(
  p_actor uuid, p_user_id uuid, p_full_name text, p_email text, p_role text, p_scope_key text
)
returns public.profiles
language plpgsql security definer
set search_path = ''
as $$
declare
  created_row public.profiles;
begin
  perform 1 from public.profiles a where a.id=p_actor and a.role='admin_geral'
    and a.scope_key='global' and a.status='active' for share;
  if not found then raise exception using errcode='42501', message='admin_required'; end if;
  insert into public.profiles(id,full_name,email,role,scope_key,status)
    values(p_user_id,p_full_name,p_email,p_role,p_scope_key,'active')
    returning * into created_row;
  return created_row;
end;
$$;

revoke all on function public.admin_create_profile(uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.admin_create_profile(uuid,uuid,text,text,text,text) to service_role;

create or replace function public.publish_cardapio(
  p_actor uuid, p_scope_key text, p_format text, p_content jsonb,
  p_storage_path text, p_file_name text
)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  previous_path text;
begin
  perform 1 from public.profiles p where p.id=p_actor and p.role='restaurante'
    and p.status='active' and p.scope_key=p_scope_key for share;
  if not found then
    raise exception using errcode='42501', message='active_restaurant_required';
  end if;
  select storage_path into previous_path from public.cardapios
    where scope_key=p_scope_key for update;
  insert into public.cardapios(scope_key,format,content,storage_path,file_name,published,updated_at)
    values(p_scope_key,p_format,p_content,p_storage_path,p_file_name,true,now())
  on conflict(scope_key) do update set format=excluded.format, content=excluded.content,
    storage_path=excluded.storage_path, file_name=excluded.file_name, published=true,
    updated_at=now();
  insert into public.cardapio_audit(scope_key,actor_id,action,format)
    values(p_scope_key,p_actor,case when p_format='pdf' then 'publish_pdf' else 'publish_text' end,p_format);
  return previous_path;
end;
$$;

create or replace function public.unpublish_cardapio(p_actor uuid, p_scope_key text)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  previous_path text;
begin
  perform 1 from public.profiles p where p.id=p_actor and p.role='restaurante'
    and p.status='active' and p.scope_key=p_scope_key for share;
  if not found then
    raise exception using errcode='42501', message='active_restaurant_required';
  end if;
  select storage_path into previous_path from public.cardapios
    where scope_key=p_scope_key for update;
  delete from public.cardapios where scope_key=p_scope_key;
  insert into public.cardapio_audit(scope_key,actor_id,action,format)
    values(p_scope_key,p_actor,'unpublish',null);
  return previous_path;
end;
$$;

revoke all on function public.publish_cardapio(uuid,text,text,jsonb,text,text) from public, anon, authenticated;
revoke all on function public.unpublish_cardapio(uuid,text) from public, anon, authenticated;
grant execute on function public.publish_cardapio(uuid,text,text,jsonb,text,text) to service_role;
grant execute on function public.unpublish_cardapio(uuid,text) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cardapios', 'cardapios', false, 20971520, array['application/pdf'])
on conflict (id) do update set public=false, file_size_limit=20971520, allowed_mime_types=array['application/pdf'];

create policy menu_staging_insert_own_restaurant on storage.objects
  for insert to authenticated
  with check (
    bucket_id='cardapios' and (storage.foldername(name))[1]='staging'
    and (storage.foldername(name))[2]=(select auth.uid())::text
    and name ~ ('^staging/' || (select auth.uid())::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]pdf$')
    and (select public.current_active_restaurant_scope()) is not null
  );

create policy menu_staging_delete_own_restaurant on storage.objects
  for delete to authenticated
  using (
    bucket_id='cardapios' and (storage.foldername(name))[1]='staging'
    and (storage.foldername(name))[2]=(select auth.uid())::text
    and name ~ ('^staging/' || (select auth.uid())::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]pdf$')
    and (select public.current_active_restaurant_scope()) is not null
  );

revoke all on storage.objects from anon, authenticated;
grant insert, delete on storage.objects to authenticated;

do $$ begin
  alter publication supabase_realtime add table public.cardapios;
exception when duplicate_object then null;
when undefined_object then null;
end $$;

