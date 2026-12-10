begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(18);

insert into auth.users (id, aud, role, email)
values
  ('10000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'poc-restaurant@invalid.test'),
  ('10000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'poc-other-restaurant@invalid.test'),
  ('10000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'poc-admin@invalid.test'),
  ('10000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'poc-blocked@invalid.test'),
  ('10000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'poc-invalid-profile@invalid.test');

insert into public.poc_profiles (id, email, role, scope_key, status)
values
  ('10000000-0000-4000-8000-000000000001', 'poc-restaurant@invalid.test', 'restaurante', 'leCafe', 'active'),
  ('10000000-0000-4000-8000-000000000002', 'poc-other-restaurant@invalid.test', 'restaurante', 'thiane', 'active'),
  ('10000000-0000-4000-8000-000000000003', 'poc-admin@invalid.test', 'admin_geral', 'global', 'active'),
  ('10000000-0000-4000-8000-000000000004', 'poc-blocked@invalid.test', 'restaurante', 'leCafe', 'blocked');

select extensions.throws_ok(
  $$insert into public.poc_profiles (id, email, role, scope_key) values ('10000000-0000-4000-8000-000000000005', 'bad-admin-scope@invalid.test', 'admin_geral', 'leCafe')$$,
  '23514',
  null,
  'profile constraints reject Admin Geral outside global scope'
);
select extensions.throws_ok(
  $$insert into public.poc_profiles (id, email, role, scope_key) values ('10000000-0000-4000-8000-000000000005', 'bad-restaurant-scope@invalid.test', 'restaurante', 'global')$$,
  '23514',
  null,
  'profile constraints reject a restaurant outside restaurant scopes'
);

insert into public.poc_scope_records (scope_key, record_value)
values ('leCafe', 'own-scope'), ('thiane', 'other-scope');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);

select extensions.is(
  (select count(*)::integer from public.poc_profiles),
  1,
  'a user can read only their own profile'
);
select extensions.is(
  (select count(*)::integer from public.poc_profiles where id = '10000000-0000-4000-8000-000000000002'),
  0,
  'a user cannot read another restaurant profile'
);
select extensions.throws_ok(
  $$update public.poc_profiles set role = 'admin_geral', scope_key = 'global' where id = auth.uid()$$,
  '42501',
  null,
  'a user cannot change their own role or scope'
);
select extensions.throws_ok(
  $$update public.poc_profiles set status = 'blocked' where id = auth.uid()$$,
  '42501',
  null,
  'a user cannot block their own account'
);
select extensions.throws_ok(
  $$update public.poc_profiles set status = 'active' where id = '10000000-0000-4000-8000-000000000004'$$,
  '42501',
  null,
  'a user cannot unlock another account'
);
select extensions.is(
  (select count(*)::integer from public.poc_scope_records where scope_key = 'leCafe'),
  1,
  'a restaurant can read records in its own scope'
);
select extensions.is(
  (select count(*)::integer from public.poc_scope_records where scope_key = 'thiane'),
  0,
  'a leCafe restaurant cannot read thiane records'
);
select extensions.throws_ok(
  $$insert into public.poc_scope_records (scope_key, record_value) values ('thiane', 'forbidden')$$,
  '42501',
  null,
  'a leCafe restaurant cannot insert records in thiane scope'
);
select extensions.throws_ok(
  $$update public.poc_scope_records set record_value = 'forbidden-update' where scope_key = 'thiane'$$,
  '42501',
  null,
  'a leCafe restaurant cannot update records in thiane scope'
);
select extensions.throws_ok(
  $$delete from public.poc_profiles where id = auth.uid()$$,
  '42501',
  null,
  'a user cannot delete their profile'
);

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000004', true);
select extensions.is(
  (select count(*)::integer from public.poc_scope_records),
  0,
  'a blocked restaurant cannot read scoped records'
);
select extensions.is(
  (select count(*)::integer from public.poc_profiles where id = auth.uid() and status = 'blocked'),
  1,
  'a blocked user can see their own blocked status'
);
select extensions.throws_ok(
  $$update public.poc_profiles set status = 'active' where id = auth.uid()$$,
  '42501',
  null,
  'a blocked user cannot unlock their own account'
);

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000003', true);
select extensions.is(
  (select count(*)::integer from public.poc_scope_records),
  0,
  'Admin Geral does not bypass tenant RLS on scoped data'
);

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
select extensions.is(
  (select count(*)::integer from public.poc_scope_records where scope_key = 'leCafe'),
  0,
  'a thiane restaurant cannot read leCafe records'
);

reset role;
set local role anon;
select extensions.throws_ok(
  $$select * from public.poc_profiles$$,
  '42501',
  null,
  'anonymous users cannot query profiles'
);

select extensions.finish();
rollback;
