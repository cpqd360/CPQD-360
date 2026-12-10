begin;

create table public.events (
  id uuid primary key default gen_random_uuid(),
  source text not null default 'manual'
    check (source in ('manual', 'google_calendar')),
  source_calendar_id text,
  source_event_id text,
  record_type text not null
    check (record_type in ('event', 'bridge', 'institutional_date')),
  title text not null
    check (length(btrim(title)) between 1 and 160),
  description text
    check (description is null or length(description) <= 10000),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  all_day boolean not null default false,
  location text
    check (location is null or length(btrim(location)) <= 240),
  image_path text
    check (
      image_path is null or
      image_path ~* '^events/[0-9a-f-]{36}/[a-z0-9][a-z0-9._-]{0,119}\.(jpg|jpeg|png|webp)$'
    ),
  published boolean not null default false,
  published_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint events_time_range_check check (ends_at > starts_at),
  constraint events_source_identity_check check (
    (source = 'manual' and source_calendar_id is null and source_event_id is null) or
    (source = 'google_calendar'
      and nullif(btrim(source_calendar_id), '') is not null
      and nullif(btrim(source_event_id), '') is not null)
  ),
  constraint events_all_day_midnight_check check (
    not all_day or (
      starts_at = (
        (starts_at at time zone 'America/Sao_Paulo')::date::timestamp
        at time zone 'America/Sao_Paulo'
      ) and
      ends_at = (
        (ends_at at time zone 'America/Sao_Paulo')::date::timestamp
        at time zone 'America/Sao_Paulo'
      )
    )
  ),
  constraint events_published_at_check check (published = (published_at is not null))
);

create unique index events_google_source_identity_uidx
  on public.events (source_calendar_id, source_event_id)
  where source = 'google_calendar';

comment on table public.events is
  'Eventos públicos, emendas e datas institucionais do calendário CPQD.';
comment on column public.events.record_type is
  'Classificação: evento comum, emenda ou outra data institucional.';
comment on column public.events.ends_at is
  'Limite exclusivo do período. Para dia inteiro, representa a meia-noite local após o último dia.';
comment on column public.events.all_day is
  'Quando verdadeiro, início e fim são meia-noite no fuso America/Sao_Paulo.';
comment on column public.events.image_path is
  'Caminho do objeto no bucket público event-images; imagens são opcionais.';

create index events_published_calendar_idx
  on public.events (starts_at, ends_at)
  where published;
create index events_admin_calendar_idx
  on public.events (starts_at, ends_at);
create index events_type_start_idx
  on public.events (record_type, starts_at);

create function public.is_active_event_manager()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.status = 'active'
      and (
        (p.role = 'admin_geral' and p.scope_key = 'global') or
        p.role = 'polis'
      )
  );
$$;

revoke all on function public.is_active_event_manager() from public, anon;
grant execute on function public.is_active_event_manager() to authenticated;

create function public.events_set_audit_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  changed_at timestamptz := now();
begin
  if tg_op = 'INSERT' then
    new.created_at := changed_at;
    new.updated_at := changed_at;
    new.created_by := (select auth.uid());
    new.updated_by := (select auth.uid());
    new.published_at := case when new.published then changed_at else null end;
  else
    new.created_at := old.created_at;
    new.created_by := old.created_by;
    new.updated_at := changed_at;
    new.updated_by := (select auth.uid());
    if new.published and not old.published then
      new.published_at := changed_at;
    elsif new.published then
      new.published_at := old.published_at;
    else
      new.published_at := null;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.events_set_audit_fields() from public, anon, authenticated;

create trigger events_set_audit_fields_before_write
before insert or update on public.events
for each row execute function public.events_set_audit_fields();

alter table public.events enable row level security;
revoke all on table public.events from public, anon, authenticated;
grant select on table public.events to anon, authenticated;
grant insert, update, delete on table public.events to authenticated;
grant select, insert, update, delete on table public.events to service_role;

create policy events_public_read_published
  on public.events
  for select to anon, authenticated
  using (published);

create policy events_manager_read_all
  on public.events
  for select to authenticated
  using ((select public.is_active_event_manager()));

create policy events_manager_insert
  on public.events
  for insert to authenticated
  with check ((select public.is_active_event_manager()));

create policy events_manager_update
  on public.events
  for update to authenticated
  using ((select public.is_active_event_manager()))
  with check ((select public.is_active_event_manager()));

create policy events_manager_delete
  on public.events
  for delete to authenticated
  using ((select public.is_active_event_manager()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'event-images', 'event-images', true, 5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1
    from storage.buckets b
    where b.id = 'event-images'
      and b.public
      and b.file_size_limit = 5242880
      and cardinality(b.allowed_mime_types) = 3
      and b.allowed_mime_types @> array['image/jpeg', 'image/png', 'image/webp']
  ) then
    raise exception 'event-images bucket exists with unexpected settings';
  end if;
end;
$$;

-- Public bucket URLs allow visitors to fetch known image paths without a list policy.
-- Object writes remain restricted to active Admin Geral and Pólis profiles.
create policy event_images_manager_insert
  on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'event-images'
    and (select public.is_active_event_manager())
    and name ~* '^events/[0-9a-f-]{36}/[a-z0-9][a-z0-9._-]{0,119}\.(jpg|jpeg|png|webp)$'
  );

create policy event_images_manager_delete
  on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'event-images'
    and (select public.is_active_event_manager())
    and name ~* '^events/[0-9a-f-]{36}/[a-z0-9][a-z0-9._-]{0,119}\.(jpg|jpeg|png|webp)$'
  );

commit;
