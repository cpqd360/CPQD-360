begin;

-- These are the exact permissive policies installed for event-images by
-- 20261203000100_cpqd_events.sql. Authenticated writes now pass through the
-- Edge Function, which validates the user and image before using service_role.
drop policy if exists event_images_manager_insert on storage.objects;
drop policy if exists event_images_manager_delete on storage.objects;

-- Grants on storage.objects are shared with the cardapios staging flow, so
-- keep them intact and block direct writes only for event-images. service_role
-- bypasses RLS and retains its existing storage.objects privileges.
create policy event_images_backend_only_insert
  on storage.objects as restrictive
  for insert to anon, authenticated
  with check (bucket_id <> 'event-images');

create policy event_images_backend_only_update
  on storage.objects as restrictive
  for update to anon, authenticated
  using (bucket_id <> 'event-images')
  with check (bucket_id <> 'event-images');

create policy event_images_backend_only_delete
  on storage.objects as restrictive
  for delete to anon, authenticated
  using (bucket_id <> 'event-images');

commit;
