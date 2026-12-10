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
  if p_scope_key not in ('leCafe','thiane','laranjaLima','villani') then
    raise exception using errcode='42501', message='invalid_menu_scope';
  end if;
  perform 1 from public.profiles p where p.id=p_actor and p.status='active'
    and ((p.role='admin_geral' and p.scope_key='global')
      or (p.role='restaurante' and p.scope_key=p_scope_key))
    for share;
  if not found then
    raise exception using errcode='42501', message='active_menu_manager_required';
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
  if p_scope_key not in ('leCafe','thiane','laranjaLima','villani') then
    raise exception using errcode='42501', message='invalid_menu_scope';
  end if;
  perform 1 from public.profiles p where p.id=p_actor and p.status='active'
    and ((p.role='admin_geral' and p.scope_key='global')
      or (p.role='restaurante' and p.scope_key=p_scope_key))
    for share;
  if not found then
    raise exception using errcode='42501', message='active_menu_manager_required';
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

drop policy if exists menu_staging_insert_own_restaurant on storage.objects;
drop policy if exists menu_staging_delete_own_restaurant on storage.objects;
create policy menu_staging_insert_active_menu_manager on storage.objects
  for insert to authenticated
  with check (
    bucket_id='cardapios' and (storage.foldername(name))[1]='staging'
    and (storage.foldername(name))[2]=(select auth.uid())::text
    and name ~ ('^staging/' || (select auth.uid())::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]pdf$')
    and ((select public.is_active_admin()) or (select public.current_active_restaurant_scope()) is not null)
  );
create policy menu_staging_delete_active_menu_manager on storage.objects
  for delete to authenticated
  using (
    bucket_id='cardapios' and (storage.foldername(name))[1]='staging'
    and (storage.foldername(name))[2]=(select auth.uid())::text
    and name ~ ('^staging/' || (select auth.uid())::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]pdf$')
    and ((select public.is_active_admin()) or (select public.current_active_restaurant_scope()) is not null)
  );
