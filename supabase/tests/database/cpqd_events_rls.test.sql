begin;
create extension if not exists pgtap with schema extensions;
select extensions.no_plan();

insert into auth.users (id, aud, role, email)
values
 ('30000000-0000-4000-8000-000000000001','authenticated','authenticated','events-admin@invalid.test'),
 ('30000000-0000-4000-8000-000000000002','authenticated','authenticated','events-polis@invalid.test'),
 ('30000000-0000-4000-8000-000000000003','authenticated','authenticated','events-restaurant@invalid.test'),
 ('30000000-0000-4000-8000-000000000004','authenticated','authenticated','events-blocked-admin@invalid.test'),
 ('30000000-0000-4000-8000-000000000005','authenticated','authenticated','events-blocked-polis@invalid.test'),
 ('30000000-0000-4000-8000-000000000006','authenticated','authenticated','events-blocked-restaurant@invalid.test');

-- Alternative Admin Geral/Pólis scopes are not valid profile fixtures:
-- profiles_role_scope_check already rejects those role/scope combinations.
insert into public.profiles (id, full_name, email, role, scope_key, status)
values
 ('30000000-0000-4000-8000-000000000001','Events Admin','events-admin@invalid.test','admin_geral','global','active'),
 ('30000000-0000-4000-8000-000000000002','Events Pólis','events-polis@invalid.test','polis','polis','active'),
 ('30000000-0000-4000-8000-000000000003','Events Restaurant','events-restaurant@invalid.test','restaurante','leCafe','active'),
 ('30000000-0000-4000-8000-000000000004','Blocked Events Admin','events-blocked-admin@invalid.test','admin_geral','global','blocked'),
 ('30000000-0000-4000-8000-000000000005','Blocked Events Pólis','events-blocked-polis@invalid.test','polis','polis','blocked'),
 ('30000000-0000-4000-8000-000000000006','Blocked Events Restaurant','events-blocked-restaurant@invalid.test','restaurante','thiane','blocked');

insert into public.events
  (id, record_type, title, starts_at, ends_at, all_day, published)
values
 ('40000000-0000-4000-8000-000000000001','event','Fixture public event',
  '2099-08-17 10:00:00-03','2099-08-17 11:00:00-03',false,true),
 ('40000000-0000-4000-8000-000000000002','bridge','Fixture multi-day bridge',
  '2099-08-17 00:00:00-03','2099-08-20 00:00:00-03',true,true),
 ('40000000-0000-4000-8000-000000000003','institutional_date','Fixture draft date',
  '2099-09-01 09:00:00-03','2099-09-01 10:00:00-03',false,false);

reset role;
set local role service_role;
insert into storage.objects (bucket_id,name)
values ('event-images','events/40000000-0000-4000-8000-000000000001/storage-policy-fixture.png');
reset role;

select extensions.throws_ok($$
  insert into public.events (record_type,title,starts_at,ends_at)
  values ('unknown','Bad type','2099-01-01 10:00:00-03','2099-01-01 11:00:00-03')
$$, '23514', null, 'only defined event record types are accepted');
select extensions.throws_ok($$
  insert into public.events (record_type,title,starts_at,ends_at)
  values ('event','Bad range','2099-01-01 11:00:00-03','2099-01-01 10:00:00-03')
$$, '23514', null, 'event end must follow event start');
select extensions.throws_ok($$
  insert into public.events (record_type,title,starts_at,ends_at,image_path)
  values ('event','Bad image path','2099-01-01 10:00:00-03','2099-01-01 11:00:00-03','events/not-a-uuid/file.gif')
$$, '23514', null, 'event image path must use the event-images path and allowed extension');
select extensions.throws_ok($$
  insert into public.events (record_type,title,starts_at,ends_at,all_day)
  values ('bridge','Bad all-day range','2099-01-01 09:00:00-03','2099-01-01 10:00:00-03',true)
$$, '23514', null, 'all-day periods use local midnight boundaries');
select extensions.throws_ok($$
  insert into public.events (source,record_type,title,starts_at,ends_at)
  values ('google_calendar','event','Missing source identity','2099-01-02 10:00:00-03','2099-01-02 11:00:00-03')
$$, '23514', null, 'Google Calendar events require calendar and event identifiers');
select extensions.throws_ok($$
  insert into public.events (source,source_calendar_id,source_event_id,record_type,title,starts_at,ends_at)
  values ('manual','calendar-1','event-1','event','Manual with external identity','2099-01-03 10:00:00-03','2099-01-03 11:00:00-03')
$$, '23514', null, 'manual events do not accept external source identifiers');
select extensions.lives_ok($$
  insert into public.events (record_type,title,starts_at,ends_at)
  values
   ('event','Manual without source identity one','2099-01-04 10:00:00-03','2099-01-04 11:00:00-03'),
   ('event','Manual without source identity two','2099-01-05 10:00:00-03','2099-01-05 11:00:00-03')
$$, 'multiple manual events can be created without external identifiers');
select extensions.lives_ok($$
  insert into public.events (source,source_calendar_id,source_event_id,record_type,title,starts_at,ends_at)
  values ('google_calendar','shared-calendar@example.test','google-event-123','institutional_date','Imported date',
    '2099-01-06 00:00:00-03','2099-01-07 00:00:00-03')
$$, 'a Google Calendar event can be represented by its source identity');
select extensions.throws_ok($$
  insert into public.events (source,source_calendar_id,source_event_id,record_type,title,starts_at,ends_at)
  values ('google_calendar','shared-calendar@example.test','google-event-123','institutional_date','Duplicate imported date',
    '2099-01-06 00:00:00-03','2099-01-07 00:00:00-03')
$$, '23505', null, 'the same imported event cannot be duplicated for one source calendar');
select extensions.ok(
  (select b.public
     and b.file_size_limit = 5242880
     and b.allowed_mime_types @> array['image/jpeg','image/png','image/webp']
   from storage.buckets b where b.id = 'event-images'),
  'event-images is public-read, limited to 5 MiB and approved image MIME types'
);

set local role anon;
select extensions.is(
  (select count(*)::int from public.events),
  2,
  'visitors can read published events and bridges'
);
select extensions.is(
  (select count(*)::int from public.events where not published),
  0,
  'visitors cannot read drafts'
);
select extensions.throws_ok($$
  insert into public.events (record_type,title,starts_at,ends_at)
  values ('event','Anonymous write','2099-10-01 10:00:00-03','2099-10-01 11:00:00-03')
$$, '42501', null, 'visitors cannot create event rows');
select extensions.throws_ok($$
  update public.events set published = false where id = '40000000-0000-4000-8000-000000000001'
$$, '42501', null, 'visitors cannot update event rows');
select extensions.throws_ok($$
  delete from public.events where id = '40000000-0000-4000-8000-000000000001'
$$, '42501', null, 'visitors cannot delete event rows');
select extensions.throws_ok($$
  insert into storage.objects (bucket_id,name)
  values ('event-images','events/41000000-0000-4000-8000-000000000001/visitor.png')
$$, '42501', null, 'visitors cannot upload event images');

set local role authenticated;
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
select extensions.is((select count(*)::int from public.events),6,'active Admin Geral can read drafts and published records');
select extensions.lives_ok($$
  insert into public.events (id,record_type,title,starts_at,ends_at)
  values ('41000000-0000-4000-8000-000000000001','event','Admin fixture',
    '2099-10-01 10:00:00-03','2099-10-01 11:00:00-03')
$$, 'active Admin Geral can create a draft');
select extensions.is(
  (select created_by::text from public.events where id = '41000000-0000-4000-8000-000000000001'),
  '30000000-0000-4000-8000-000000000001',
  'created_by is set from the authenticated Admin Geral'
);
select extensions.lives_ok($$
  update public.events
  set published = true,
      created_by = '30000000-0000-4000-8000-000000000004',
      created_at = '2000-01-01 00:00:00+00'
  where id = '41000000-0000-4000-8000-000000000001'
$$, 'active Admin Geral can edit and publish');
select extensions.is(
  (select created_by::text from public.events where id = '41000000-0000-4000-8000-000000000001'),
  '30000000-0000-4000-8000-000000000001',
  'created_by cannot be rewritten during update'
);
select extensions.ok(
  (select updated_by::text = '30000000-0000-4000-8000-000000000001'
      and published_at is not null
      and created_at <> '2000-01-01 00:00:00+00'::timestamptz
   from public.events where id = '41000000-0000-4000-8000-000000000001'),
  'update audit fields and publication timestamp are server-managed'
);
select extensions.lives_ok($$
  update public.events set published = false
  where id = '41000000-0000-4000-8000-000000000001'
$$, 'active Admin Geral can unpublish');
select extensions.ok(
  (select not published and published_at is null
   from public.events where id = '41000000-0000-4000-8000-000000000001'),
  'unpublishing clears the current publication timestamp'
);
select extensions.lives_ok($$
  delete from public.events where id = '41000000-0000-4000-8000-000000000001'
$$, 'active Admin Geral can delete');
select extensions.is(
  (select count(*)::int from public.events where id = '41000000-0000-4000-8000-000000000001'),
  0,
  'Admin Geral deletion removes the event'
);
select extensions.throws_ok($$
  insert into storage.objects (bucket_id,name)
  values ('event-images','events/41000000-0000-4000-8000-000000000001/admin.png')
$$, '42501', null, 'Admin Geral cannot write directly to event-images');
with changed as (
  update storage.objects set name = 'events/40000000-0000-4000-8000-000000000001/changed.png'
  where bucket_id = 'event-images'
    and name = 'events/40000000-0000-4000-8000-000000000001/storage-policy-fixture.png'
  returning 1
)
select extensions.is((select count(*)::int from changed), 0,
  'authenticated managers cannot update event-images objects directly');
select extensions.throws_ok($$
  delete from storage.objects
  where bucket_id = 'event-images'
    and name = 'events/40000000-0000-4000-8000-000000000001/storage-policy-fixture.png'
$$, '42501', 'Direct deletion from storage tables is not allowed. Use the Storage API instead.',
  'authenticated managers cannot delete event-images objects directly via SQL');
reset role;
set local role service_role;
select extensions.is(
  (select count(*)::int from storage.objects
   where bucket_id = 'event-images'
     and name = 'events/40000000-0000-4000-8000-000000000001/storage-policy-fixture.png'),
  1,
  'denied event image deletion leaves the object intact'
);
reset role;
set local role authenticated;

select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000002',true);
select extensions.is((select count(*)::int from public.events),6,'active Pólis can read drafts and published records');
select extensions.lives_ok($$
  insert into public.events (id,record_type,title,starts_at,ends_at)
  values ('42000000-0000-4000-8000-000000000001','institutional_date','Pólis fixture',
    '2099-10-02 10:00:00-03','2099-10-02 11:00:00-03')
$$, 'active Pólis can create institutional dates');
select extensions.is(
  (select created_by::text from public.events where id = '42000000-0000-4000-8000-000000000001'),
  '30000000-0000-4000-8000-000000000002',
  'created_by is set from the authenticated Pólis profile'
);
select extensions.lives_ok($$
  update public.events set title = 'Pólis updated fixture'
  where id = '42000000-0000-4000-8000-000000000001'
$$, 'active Pólis can edit');
select extensions.is(
  (select updated_by::text from public.events where id = '42000000-0000-4000-8000-000000000001'),
  '30000000-0000-4000-8000-000000000002',
  'updated_by is set from the authenticated Pólis profile'
);
select extensions.lives_ok($$
  delete from public.events where id = '42000000-0000-4000-8000-000000000001'
$$, 'active Pólis can delete');
select extensions.throws_ok($$
  insert into storage.objects (bucket_id,name)
  values ('event-images','events/42000000-0000-4000-8000-000000000001/polis.webp')
$$, '42501', null, 'Pólis cannot write directly to event-images');

select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000003',true);
select extensions.is((select count(*)::int from public.events),2,'restaurant administrators can read published events only');
select extensions.is(
  (select count(*)::int from public.events where not published),
  0,
  'restaurant administrators cannot read drafts'
);
select extensions.throws_ok($$
  insert into public.events (record_type,title,starts_at,ends_at)
  values ('event','Restaurant write','2099-10-03 10:00:00-03','2099-10-03 11:00:00-03')
$$, '42501', null, 'restaurant administrators cannot create events');
with changed as (
  update public.events set title = 'Unauthorized edit'
  where id = '40000000-0000-4000-8000-000000000003'
  returning id
)
select extensions.is(
  (select count(*)::int from changed),
  0,
  'restaurant administrators cannot edit drafts'
);
with removed as (
  delete from public.events
  where id = '40000000-0000-4000-8000-000000000001'
  returning id
)
select extensions.is(
  (select count(*)::int from removed),
  0,
  'restaurant administrators cannot delete published events'
);
select extensions.throws_ok($$
  insert into storage.objects (bucket_id,name)
  values ('event-images','events/43000000-0000-4000-8000-000000000001/restaurant.png')
$$, '42501', null, 'restaurant administrators cannot upload event images');
select extensions.lives_ok($$
  insert into storage.objects (bucket_id,name)
  values ('cardapios','staging/30000000-0000-4000-8000-000000000003/12345678-1234-4234-8234-123456789abc.pdf')
$$, 'event-images restriction does not block authorized cardapios staging uploads');

select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000004',true);
select extensions.is((select count(*)::int from public.events),2,'blocked Admin Geral can read published records only');
select extensions.is((select count(*)::int from public.events where not published),0,'blocked Admin Geral cannot read drafts');
select extensions.throws_ok($$
  insert into public.events (record_type,title,starts_at,ends_at)
  values ('event','Blocked admin write','2099-10-04 10:00:00-03','2099-10-04 11:00:00-03')
$$, '42501', null, 'blocked Admin Geral cannot create events');
with changed as (
  update public.events set title = 'Blocked edit'
  where id = '40000000-0000-4000-8000-000000000003'
  returning id
)
select extensions.is(
  (select count(*)::int from changed),
  0,
  'blocked Admin Geral cannot edit drafts'
);
with removed as (
  delete from public.events
  where id = '40000000-0000-4000-8000-000000000001'
  returning id
)
select extensions.is(
  (select count(*)::int from removed),
  0,
  'blocked Admin Geral cannot delete published events'
);
select extensions.throws_ok($$
  insert into storage.objects (bucket_id,name)
  values ('event-images','events/44000000-0000-4000-8000-000000000001/blocked-admin.png')
$$, '42501', null, 'blocked Admin Geral cannot upload event images');

select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000005',true);
select extensions.is((select count(*)::int from public.events),2,'blocked Pólis can read published records only');
select extensions.is((select count(*)::int from public.events where not published),0,'blocked Pólis cannot read drafts');
select extensions.throws_ok($$
  insert into public.events (record_type,title,starts_at,ends_at)
  values ('event','Blocked Pólis write','2099-10-05 10:00:00-03','2099-10-05 11:00:00-03')
$$, '42501', null, 'blocked Pólis cannot create events');
with changed as (
  update public.events set title = 'Blocked Pólis edit'
  where id = '40000000-0000-4000-8000-000000000003'
  returning id
)
select extensions.is(
  (select count(*)::int from changed),
  0,
  'blocked Pólis cannot edit drafts'
);
with removed as (
  delete from public.events
  where id = '40000000-0000-4000-8000-000000000001'
  returning id
)
select extensions.is(
  (select count(*)::int from removed),
  0,
  'blocked Pólis cannot delete published events'
);
select extensions.throws_ok($$
  insert into storage.objects (bucket_id,name)
  values ('event-images','events/45000000-0000-4000-8000-000000000001/blocked-polis.png')
$$, '42501', null, 'blocked Pólis cannot upload event images');

select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000006',true);
select extensions.is((select count(*)::int from public.events),2,'blocked restaurant can read published records only');
select extensions.is(
  (select count(*)::int from public.events where not published),
  0,
  'blocked restaurant cannot read drafts'
);
select extensions.throws_ok($$
  insert into public.events (record_type,title,starts_at,ends_at)
  values ('event','Blocked restaurant write','2099-10-06 10:00:00-03','2099-10-06 11:00:00-03')
$$, '42501', null, 'blocked restaurant cannot create events');
with changed as (
  update public.events set title = 'Blocked restaurant edit attempt'
  where id = '40000000-0000-4000-8000-000000000003'
  returning id
)
select extensions.is(
  (select count(*)::int from changed),
  0,
  'blocked restaurant cannot edit an existing draft'
);
with removed as (
  delete from public.events
  where id = '40000000-0000-4000-8000-000000000001'
  returning id
)
select extensions.is(
  (select count(*)::int from removed),
  0,
  'blocked restaurant cannot delete an existing published event'
);

reset role;
set local role service_role;
select extensions.lives_ok($$
  insert into storage.objects (bucket_id,name)
  values ('event-images','events/40000000-0000-4000-8000-000000000002/backend-write-fixture.webp')
$$, 'trusted service_role can write to event-images');
select extensions.throws_ok($$
  delete from storage.objects
  where bucket_id = 'event-images'
    and name = 'events/40000000-0000-4000-8000-000000000002/backend-write-fixture.webp'
$$, '42501', 'Direct deletion from storage tables is not allowed. Use the Storage API instead.',
  'Storage protects objects from direct SQL deletion even for service_role; backend uses the Storage API');

reset role;
select extensions.finish();
rollback;
