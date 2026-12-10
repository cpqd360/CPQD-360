begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(45);

insert into auth.users (id, aud, role, email)
values
 ('20000000-0000-4000-8000-000000000001','authenticated','authenticated','admin@invalid.test'),
 ('20000000-0000-4000-8000-000000000002','authenticated','authenticated','cafe@invalid.test'),
 ('20000000-0000-4000-8000-000000000003','authenticated','authenticated','thiane@invalid.test'),
 ('20000000-0000-4000-8000-000000000004','authenticated','authenticated','blocked@invalid.test'),
 ('20000000-0000-4000-8000-000000000005','authenticated','authenticated','other-admin@invalid.test');

insert into public.profiles (id, full_name, email, role, scope_key, status) values
 ('20000000-0000-4000-8000-000000000001','Admin','admin@invalid.test','admin_geral','global','active'),
 ('20000000-0000-4000-8000-000000000002','Cafe','cafe@invalid.test','restaurante','leCafe','active'),
 ('20000000-0000-4000-8000-000000000003','Thiane','thiane@invalid.test','restaurante','thiane','active'),
 ('20000000-0000-4000-8000-000000000004','Blocked','blocked@invalid.test','restaurante','leCafe','blocked'),
 ('20000000-0000-4000-8000-000000000005','Other Admin','other-admin@invalid.test','admin_geral','global','active');

insert into public.cardapios (scope_key, format, content, published) values
 ('leCafe','text','{"blocks":[{"type":"paragraph","runs":[{"type":"text","text":"LeCafe fake menu"}]}]}',true),
 ('thiane','text','{"blocks":[{"type":"paragraph","runs":[{"type":"text","text":"Thiane fake menu"}]}]}',true);

set local role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',true);
select extensions.is((select count(*)::int from public.profiles),1,'restaurant reads only own profile');
select extensions.is((select count(*)::int from public.profiles where id='20000000-0000-4000-8000-000000000003'),0,'restaurant cannot read another profile');
select extensions.throws_ok($$update public.profiles set role='admin_geral',scope_key='global' where id=auth.uid()$$,'42501',null,'restaurant cannot change own role/scope');
select extensions.throws_ok($$update public.profiles set status='blocked' where id=auth.uid()$$,'42501',null,'restaurant cannot block own profile');
select extensions.is((select count(*)::int from public.cardapios where scope_key='leCafe'),1,'restaurant reads own menu');
select extensions.is((select count(*)::int from public.cardapios where scope_key='thiane'),1,'restaurant can read published other scope menu');
select extensions.throws_ok($$insert into public.cardapios(scope_key,format,content) values('thiane','text','{"blocks":[]}')$$,'42501',null,'restaurant cannot publish by direct database write');
select extensions.throws_ok($$update public.cardapios set published=false where scope_key='thiane'$$,'42501',null,'restaurant cannot edit another restaurant menu');
select extensions.throws_ok($$delete from public.cardapios where scope_key='thiane'$$,'42501',null,'restaurant cannot delete another restaurant menu');
select extensions.throws_ok($$delete from public.cardapios where scope_key='leCafe'$$,'42501',null,'restaurant cannot unpublish by direct database write');
select extensions.throws_ok($$delete from public.profiles where id=auth.uid()$$,'42501',null,'restaurant cannot delete own profile');
select extensions.throws_ok($$select public.admin_create_profile(auth.uid(),auth.uid(),'Denied','denied@invalid.test','restaurante','thiane')$$,'42501',null,'restaurant cannot call user creation RPC');

select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000003',true);
select extensions.is((select count(*)::int from public.cardapios where scope_key='leCafe'),1,'thiane can read published leCafe menu');
select extensions.is((select count(*)::int from public.cardapios where scope_key='thiane'),1,'thiane reads own menu');
select extensions.throws_ok($$insert into public.cardapios(scope_key,format,content) values('leCafe','text','{"blocks":[]}')$$,'42501',null,'thiane cannot publish another restaurant menu');
select extensions.throws_ok($$update public.cardapios set published=false where scope_key='leCafe'$$,'42501',null,'thiane cannot edit another restaurant menu');
select extensions.throws_ok($$delete from public.cardapios where scope_key='leCafe'$$,'42501',null,'thiane cannot delete another restaurant menu');

select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000004',true);
select extensions.is((select count(*)::int from public.cardapios),2,'blocked restaurant can read published menus');
select extensions.is((select count(*)::int from public.profiles where id=auth.uid() and status='blocked'),1,'blocked user can see own blocked status');
select extensions.throws_ok($$update public.profiles set status='active' where id=auth.uid()$$,'42501',null,'blocked user cannot unlock self');
select extensions.throws_ok($$update public.cardapios set published=false where scope_key='leCafe'$$,'42501',null,'blocked user cannot edit menus');
select extensions.throws_ok($$delete from public.cardapios where scope_key='leCafe'$$,'42501',null,'blocked user cannot delete menus');
select extensions.throws_ok($$select public.admin_create_profile(auth.uid(),auth.uid(),'Denied','blocked-denied@invalid.test','restaurante','thiane')$$,'42501',null,'blocked user cannot create users');

select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',true);
select extensions.is((select count(*)::int from public.profiles),5,'active Admin Geral can list profiles');
select extensions.is((select count(*)::int from public.cardapios),2,'Admin Geral can consult published menus');
select extensions.throws_ok($$insert into public.profiles(id,full_name,email,role,scope_key) values(auth.uid(),'Escalation','x@invalid.test','admin_geral','global')$$,'42501',null,'Admin Geral client cannot directly create profiles');
select extensions.throws_ok($$update public.profiles set status='blocked' where id='20000000-0000-4000-8000-000000000002'$$,'42501',null,'Admin Geral client cannot directly modify profiles');
select extensions.throws_ok($$select public.unpublish_cardapio(auth.uid(),'leCafe')$$,'42501',null,'authenticated clients cannot invoke server-only publication RPC');

reset role;
set local role service_role;
select extensions.lives_ok($$select public.publish_cardapio('20000000-0000-4000-8000-000000000001','leCafe','text','{"blocks":[{"type":"paragraph","runs":[{"type":"text","text":"Admin managed Cafe"}]}]}'::jsonb,null,null)$$,'Admin Geral publishes to Le Cafe');
select extensions.is((select content #>> '{blocks,0,runs,0,text}' from public.cardapios where scope_key='leCafe'),'Admin managed Cafe','Admin Geral manages Le Cafe menu');
select extensions.lives_ok($$select public.publish_cardapio('20000000-0000-4000-8000-000000000001','thiane','text','{"blocks":[{"type":"paragraph","runs":[{"type":"text","text":"Admin managed Thiane"}]}]}'::jsonb,null,null)$$,'Admin Geral publishes to Thiane');
select extensions.is((select content #>> '{blocks,0,runs,0,text}' from public.cardapios where scope_key='thiane'),'Admin managed Thiane','Admin Geral manages Thiane menu');
select extensions.lives_ok($$select public.publish_cardapio('20000000-0000-4000-8000-000000000001','leCafe','text','{"blocks":[{"type":"paragraph","runs":[{"type":"text","text":"Admin edit"}]}]}'::jsonb,null,null)$$,'Admin Geral edits another restaurant menu');
select extensions.is((select content #>> '{blocks,0,runs,0,text}' from public.cardapios where scope_key='leCafe'),'Admin edit','Admin Geral edit replaces current menu');
select extensions.lives_ok($$select public.unpublish_cardapio('20000000-0000-4000-8000-000000000001','leCafe')$$,'Admin Geral unpublishes a restaurant menu');
select extensions.is((select count(*)::int from public.cardapios where scope_key='leCafe'),0,'Admin Geral unpublish removes menu');
select extensions.lives_ok($$select public.publish_cardapio('20000000-0000-4000-8000-000000000001','leCafe','text','{"blocks":[{"type":"paragraph","runs":[{"type":"text","text":"Cafe restored"}]}]}'::jsonb,null,null)$$,'Admin Geral restores fixture for later public-read checks');
select extensions.lives_ok($$select public.publish_cardapio('20000000-0000-4000-8000-000000000002','leCafe','text','{"blocks":[{"type":"paragraph","runs":[{"type":"text","text":"Cafe own"}]}]}'::jsonb,null,null)$$,'Restaurant publishes to own scope');
select extensions.throws_ok($$select public.publish_cardapio('20000000-0000-4000-8000-000000000002','thiane','text','{"blocks":[]}'::jsonb,null,null)$$,'42501',null,'Restaurant cannot edit another restaurant menu');
select extensions.throws_ok($$select public.unpublish_cardapio('20000000-0000-4000-8000-000000000002','thiane')$$,'42501',null,'Restaurant cannot unpublish another restaurant menu');
select extensions.throws_ok($$select public.publish_cardapio('20000000-0000-4000-8000-000000000004','leCafe','text','{"blocks":[]}'::jsonb,null,null)$$,'42501',null,'Blocked user cannot publish');
select extensions.throws_ok($$select public.unpublish_cardapio('20000000-0000-4000-8000-000000000004','leCafe')$$,'42501',null,'Blocked user cannot unpublish');

reset role;
set local role anon;
select extensions.throws_ok($$select * from public.profiles$$,'42501',null,'anonymous cannot read profiles');
select extensions.is((select count(*)::int from public.cardapios),2,'anonymous can read published menus only');
select extensions.throws_ok($$insert into public.cardapios(scope_key,format,content) values('villani','text','{"blocks":[]}')$$,'42501',null,'anonymous visitor cannot write menus directly');

select extensions.finish();
rollback;

