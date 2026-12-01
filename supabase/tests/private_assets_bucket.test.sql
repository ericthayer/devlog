-- Regression test for 20261201060000_private_assets_bucket.sql.
-- Runs in one transaction and rolls back, so it is safe against a local stack:
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/private_assets_bucket.test.sql
-- Any failed expectation raises and aborts with the message shown.
-- Do not run against production: fixtures insert into auth.users.

begin;

-- ---------------------------------------------------------------- fixtures
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'admin@test.local'),
  ('00000000-0000-0000-0000-0000000000c2', 'pub-p@test.local'),
  ('00000000-0000-0000-0000-0000000000c3', 'pub-q@test.local'),
  ('00000000-0000-0000-0000-0000000000c4', 'reader@test.local');

insert into public.user_roles (user_id, role) values
  ('00000000-0000-0000-0000-0000000000c1', 'super_admin'),
  ('00000000-0000-0000-0000-0000000000c2', 'publisher'),
  ('00000000-0000-0000-0000-0000000000c3', 'publisher'),
  ('00000000-0000-0000-0000-0000000000c4', 'reader');

insert into public.case_studies (id, title, status, author_id) values
  ('30000000-0000-0000-0000-000000000001', 'P published', 'published', '00000000-0000-0000-0000-0000000000c2'),
  ('30000000-0000-0000-0000-000000000002', 'P draft',     'draft',     '00000000-0000-0000-0000-0000000000c2'),
  ('30000000-0000-0000-0000-000000000003', 'Q draft',     'draft',     '00000000-0000-0000-0000-0000000000c3');

insert into storage.objects (bucket_id, name) values
  ('assets', '30000000-0000-0000-0000-000000000001/pub.png'),
  ('assets', '30000000-0000-0000-0000-000000000002/p-draft.png'),
  ('assets', '30000000-0000-0000-0000-000000000003/q-draft.png'),
  ('assets', 'loose/no-post.png');

create function pg_temp.act(uid text, r text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid, ''), true);
  execute format('set local role %I', r);
end $$;

create function pg_temp.visible() returns setof text language sql as $$
  select name from storage.objects
  where bucket_id = 'assets' and name like any (array['30000000-%', 'loose/%'])
  order by name;
$$;

-- ---------------------------------------------------------------- bucket
do $$ begin
  assert (select public from storage.buckets where id = 'assets') = false, 'assets bucket must be private';
  assert private.asset_path_post_id('not-a-uuid/x.png') is null, 'non-UUID folder maps to NULL';
  assert private.asset_path_post_id('30000000-0000-0000-0000-000000000001/x.png')
         = '30000000-0000-0000-0000-000000000001', 'UUID folder maps to post id';
end $$;

-- ---------------------------------------------------------------- anon
select pg_temp.act(null, 'anon');
do $$ begin
  assert array(select pg_temp.visible()) = array['30000000-0000-0000-0000-000000000001/pub.png'],
    'anon reads only files of published posts';
end $$;
reset role;

-- ---------------------------------------------------------------- reader
select pg_temp.act('00000000-0000-0000-0000-0000000000c4', 'authenticated');
do $$ begin
  assert array(select pg_temp.visible()) = array['30000000-0000-0000-0000-000000000001/pub.png'],
    'reader reads only files of published posts';
end $$;
reset role;

-- ---------------------------------------------------------------- publisher P
select pg_temp.act('00000000-0000-0000-0000-0000000000c2', 'authenticated');
do $$ begin
  assert array(select pg_temp.visible()) = array[
    '30000000-0000-0000-0000-000000000001/pub.png',
    '30000000-0000-0000-0000-000000000002/p-draft.png'
  ], 'P reads published files and own draft files, not Q drafts';
end $$;
-- unpublish: anon loses access immediately
update public.case_studies set status = 'draft' where id = '30000000-0000-0000-0000-000000000001';
reset role;
select pg_temp.act(null, 'anon');
do $$ begin
  assert (select count(*) from pg_temp.visible()) = 0, 'anon loses file access when the post is unpublished';
end $$;
reset role;

-- ---------------------------------------------------------------- super_admin
select pg_temp.act('00000000-0000-0000-0000-0000000000c1', 'authenticated');
do $$ begin
  assert (select count(*) from pg_temp.visible()) = 4, 'admin reads all files, including non-post folders';
end $$;
reset role;

rollback;
