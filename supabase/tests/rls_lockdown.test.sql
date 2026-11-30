-- RLS regression test for 20261130060000_lock_down_rls.sql.
-- Runs in one transaction and rolls back, so it is safe against a local stack:
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_lockdown.test.sql
-- Any failed expectation raises and aborts with the message shown.
-- Do not run against production: fixtures insert into auth.users.

begin;

-- ---------------------------------------------------------------- fixtures
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'pub-p@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'pub-q@test.local'),
  ('00000000-0000-0000-0000-00000000000d', 'reader@test.local'),
  ('00000000-0000-0000-0000-00000000000e', 'norole@test.local');

insert into public.user_roles (user_id, role) values
  ('00000000-0000-0000-0000-00000000000a', 'super_admin'),
  ('00000000-0000-0000-0000-00000000000b', 'publisher'),
  ('00000000-0000-0000-0000-00000000000c', 'publisher'),
  ('00000000-0000-0000-0000-00000000000d', 'reader');

insert into public.case_studies (id, title, status, author_id) values
  ('10000000-0000-0000-0000-000000000001', 'P draft',      'draft',     '00000000-0000-0000-0000-00000000000b'),
  ('10000000-0000-0000-0000-000000000002', 'P published',  'published', '00000000-0000-0000-0000-00000000000b'),
  ('10000000-0000-0000-0000-000000000003', 'Q draft',      'draft',     '00000000-0000-0000-0000-00000000000c'),
  ('10000000-0000-0000-0000-000000000004', 'Legacy draft', 'draft',     null),
  ('10000000-0000-0000-0000-000000000005', 'P archived',   'archived',  '00000000-0000-0000-0000-00000000000b');

insert into public.assets (case_study_id, ai_name)
select id, 'a-' || title from public.case_studies;

insert into storage.objects (bucket_id, name) values
  ('assets', '10000000-0000-0000-0000-000000000001/p-draft.png'),
  ('assets', '10000000-0000-0000-0000-000000000003/q-draft.png');

-- helper to run assertions as a given actor
create function pg_temp.act(uid text, r text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid, ''), true);
  execute format('set local role %I', r);
end $$;

-- ---------------------------------------------------------------- anon
select pg_temp.act(null, 'anon');
do $$ begin
  assert (select count(*) from public.case_studies) = 1, 'anon must see only published posts';
  assert (select count(*) from public.assets) = 1, 'anon must see only assets of published posts';
  assert (select count(*) from public.user_roles) = 0, 'anon must not read user_roles';
  assert (select count(*) from storage.objects) = 0, 'anon must not list storage';
end $$;
do $$ begin
  insert into storage.objects (bucket_id, name) values ('assets', 'x/anon.png');
  raise exception 'anon storage upload must fail';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into public.case_studies (title) values ('anon post');
  raise exception 'anon insert must fail';
exception when insufficient_privilege then null; end $$;
reset role;

-- ---------------------------------------------------------------- reader
select pg_temp.act('00000000-0000-0000-0000-00000000000d', 'authenticated');
do $$ begin
  assert (select count(*) from public.case_studies) = 1, 'reader sees only published';
  assert (select count(*) from public.user_roles) = 1, 'reader sees only own role row';
  assert (select count(*) from storage.objects) = 0, 'reader must not list storage';
end $$;
do $$ begin
  update public.user_roles set role = 'super_admin' where user_id = auth.uid();
  assert not found, 'reader must not change own role';
end $$;
do $$ begin
  insert into public.case_studies (title) values ('reader post');
  raise exception 'reader must not create posts';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into storage.objects (bucket_id, name)
  values ('assets', '10000000-0000-0000-0000-000000000002/reader.png');
  raise exception 'reader storage upload must fail';
exception when insufficient_privilege then null; end $$;
reset role;

-- ---------------------------------------------------------------- signed in, no role row
select pg_temp.act('00000000-0000-0000-0000-00000000000e', 'authenticated');
do $$ begin
  insert into public.user_roles (user_id, role) values (auth.uid(), 'publisher');
  raise exception 'self-insert as publisher must fail';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into public.user_roles (user_id, role) values (auth.uid(), 'super_admin');
  raise exception 'self-insert as super_admin must fail';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into public.user_roles (user_id, role, publisher_requested) values ('00000000-0000-0000-0000-00000000000d', 'reader', true);
  raise exception 'inserting a row for another user must fail';
exception when insufficient_privilege or unique_violation then null; end $$;
-- the sign-up path: reader row with a publisher request
insert into public.user_roles (user_id, role, publisher_requested) values (auth.uid(), 'reader', true);
reset role;

-- ---------------------------------------------------------------- publisher P
select pg_temp.act('00000000-0000-0000-0000-00000000000b', 'authenticated');
do $$ begin
  assert (select count(*) from public.case_studies) = 3, 'P sees published + own draft + own archived';
  assert not exists (select 1 from public.case_studies where title = 'Q draft'), 'P must not see Q draft';
  assert (select count(*) from storage.objects) = 1, 'P lists only own post files';
end $$;
-- create a post the way the app does (no author_id in payload)
insert into public.case_studies (id, title) values ('10000000-0000-0000-0000-000000000006', 'P new');
do $$ begin
  assert (select author_id from public.case_studies where id = '10000000-0000-0000-0000-000000000006')
         = '00000000-0000-0000-0000-00000000000b', 'author_id must default to caller';
end $$;
insert into public.assets (case_study_id, ai_name) values ('10000000-0000-0000-0000-000000000006', 'new');
insert into storage.objects (bucket_id, name) values ('assets', '10000000-0000-0000-0000-000000000006/new.png');
update storage.objects set name = name where name = '10000000-0000-0000-0000-000000000006/new.png';
update public.case_studies set status = 'published' where id = '10000000-0000-0000-0000-000000000001';
do $$ begin
  update public.case_studies set title = 'hijack' where id = '10000000-0000-0000-0000-000000000003';
  assert not found, 'P must not edit Q draft';
  update public.case_studies set title = 'hijack' where id = '10000000-0000-0000-0000-000000000004';
  assert not found, 'P must not edit legacy (unowned) draft';
  delete from public.assets where case_study_id = '10000000-0000-0000-0000-000000000003';
  assert not found, 'P must not delete Q assets';
end $$;
do $$ begin
  insert into public.case_studies (title, author_id) values ('spoof', '00000000-0000-0000-0000-00000000000c');
  raise exception 'P must not create a post as Q';
exception when insufficient_privilege then null; end $$;
do $$ begin
  update public.case_studies set author_id = '00000000-0000-0000-0000-00000000000c'
  where id = '10000000-0000-0000-0000-000000000002';
  raise exception 'P must not hand a post to Q';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into public.assets (case_study_id, ai_name) values ('10000000-0000-0000-0000-000000000003', 'x');
  raise exception 'P must not add assets to Q post';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into storage.objects (bucket_id, name) values ('assets', '10000000-0000-0000-0000-000000000003/x.png');
  raise exception 'P must not upload into Q post folder';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into storage.objects (bucket_id, name) values ('assets', 'not-a-uuid/x.png');
  raise exception 'P must not upload outside a post folder';
exception when insufficient_privilege then null; end $$;
do $$ begin
  update public.user_roles set role = 'reader' where user_id = '00000000-0000-0000-0000-00000000000d';
  assert not found, 'P must not change other roles';
end $$;
reset role;

-- ---------------------------------------------------------------- super_admin
select pg_temp.act('00000000-0000-0000-0000-00000000000a', 'authenticated');
do $$ begin
  assert (select count(*) from public.case_studies) = 6, 'admin sees every post';
  assert (select count(*) from public.user_roles) = 5, 'admin sees every role row';
end $$;
update public.user_roles set role = 'publisher', publisher_requested = false
where user_id = '00000000-0000-0000-0000-00000000000e';
update public.case_studies set title = 'Legacy draft (edited)' where id = '10000000-0000-0000-0000-000000000004';
insert into storage.objects (bucket_id, name) values ('assets', 'not-a-uuid/admin.png');
do $$ begin
  assert (select count(*) from public.get_all_users_with_emails()) = 5, 'admin RPC lists users';
end $$;
reset role;

-- promoted user can now publish
select pg_temp.act('00000000-0000-0000-0000-00000000000e', 'authenticated');
insert into public.case_studies (title) values ('promoted user post');
reset role;

-- ---------------------------------------------------------------- RPC lockout
select pg_temp.act(null, 'anon');
do $$ begin
  perform public.get_all_users_with_emails();
  raise exception 'anon must not execute admin RPC';
exception when insufficient_privilege then null; end $$;
reset role;

select 'rls_lockdown: all assertions passed' as result;
rollback;
