-- Regression test for 20261130120000_post_publishing_fields.sql.
-- Runs in one transaction and rolls back, so it is safe against a local stack:
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/post_publishing.test.sql
-- Any failed expectation raises and aborts with the message shown.
-- Do not run against production: fixtures insert into auth.users.

begin;

-- ---------------------------------------------------------------- fixtures
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@test.local'),
  ('00000000-0000-0000-0000-0000000000b1', 'pub-p@test.local'),
  ('00000000-0000-0000-0000-0000000000c1', 'pub-q@test.local'),
  ('00000000-0000-0000-0000-0000000000d1', 'reader@test.local');

insert into public.user_roles (user_id, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'super_admin'),
  ('00000000-0000-0000-0000-0000000000b1', 'publisher'),
  ('00000000-0000-0000-0000-0000000000c1', 'publisher'),
  ('00000000-0000-0000-0000-0000000000d1', 'reader');

create function pg_temp.act(uid text, r text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid, ''), true);
  execute format('set local role %I', r);
end $$;

-- ---------------------------------------------------------------- slug generation
select pg_temp.act('00000000-0000-0000-0000-0000000000b1', 'authenticated');

insert into public.case_studies (id, title, status) values
  ('20000000-0000-0000-0000-000000000001', '  Design Tokens: v2 — Rollout!  ', 'draft'),
  ('20000000-0000-0000-0000-000000000002', 'Design tokens v2 rollout', 'draft'),
  ('20000000-0000-0000-0000-000000000003', '!!!', 'draft');

do $$ begin
  assert (select slug from public.case_studies where id = '20000000-0000-0000-0000-000000000001')
    = 'design-tokens-v2-rollout', 'slug is lowercase kebab from title';
  assert (select slug from public.case_studies where id = '20000000-0000-0000-0000-000000000002')
    = 'design-tokens-v2-rollout-2', 'duplicate slug gets a numeric suffix';
  assert (select slug from public.case_studies where id = '20000000-0000-0000-0000-000000000003')
    = 'post', 'title with no letters falls back to "post"';
  assert (select published_at from public.case_studies where id = '20000000-0000-0000-0000-000000000001') is null,
    'drafts have no published_at';
  assert (select updated_at from public.case_studies where id = '20000000-0000-0000-0000-000000000001') is not null,
    'updated_at set on insert';
end $$;

-- Uniqueness sees drafts the caller cannot read (another author's draft).
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000c1', 'authenticated');
insert into public.case_studies (id, title, status) values
  ('20000000-0000-0000-0000-000000000004', 'Design tokens v2 rollout', 'draft');
do $$ begin
  assert (select slug from public.case_studies where id = '20000000-0000-0000-0000-000000000004')
    = 'design-tokens-v2-rollout-3', 'slug uniqueness ignores RLS visibility';
end $$;

-- Draft slug can be edited, and is normalised.
update public.case_studies set slug = 'Q Custom Slug' where id = '20000000-0000-0000-0000-000000000004';
do $$ begin
  assert (select slug from public.case_studies where id = '20000000-0000-0000-0000-000000000004')
    = 'q-custom-slug', 'draft slug edit is normalised';
end $$;

-- A blank slug in an update keeps the old one (e.g. an editor payload without slug).
update public.case_studies set slug = '' where id = '20000000-0000-0000-0000-000000000004';
do $$ begin
  assert (select slug from public.case_studies where id = '20000000-0000-0000-0000-000000000004')
    = 'q-custom-slug', 'blank slug keeps existing slug';
end $$;

-- ---------------------------------------------------------------- set_post_status
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000b1', 'authenticated');

select public.set_post_status('20000000-0000-0000-0000-000000000001', 'published');
do $$ begin
  assert (select status from public.case_studies where id = '20000000-0000-0000-0000-000000000001') = 'published',
    'author can publish own post';
  assert (select published_at from public.case_studies where id = '20000000-0000-0000-0000-000000000001') is not null,
    'first publish sets published_at';
end $$;

-- Pin published_at to a known value, then unpublish and republish: it must not move.
reset role;
update public.case_studies set status = 'published' where id = '20000000-0000-0000-0000-000000000001';
alter table public.case_studies disable trigger case_studies_publishing_fields;
update public.case_studies set published_at = '2026-01-01T00:00:00Z' where id = '20000000-0000-0000-0000-000000000001';
alter table public.case_studies enable trigger case_studies_publishing_fields;
select pg_temp.act('00000000-0000-0000-0000-0000000000b1', 'authenticated');

select public.set_post_status('20000000-0000-0000-0000-000000000001', 'draft');
select public.set_post_status('20000000-0000-0000-0000-000000000001', 'published');
do $$ begin
  assert (select published_at from public.case_studies where id = '20000000-0000-0000-0000-000000000001')
    = '2026-01-01T00:00:00Z'::timestamptz, 'published_at never changes after first publish';
end $$;

-- Client cannot overwrite published_at directly.
update public.case_studies set published_at = '2030-01-01T00:00:00Z' where id = '20000000-0000-0000-0000-000000000001';
do $$ begin
  assert (select published_at from public.case_studies where id = '20000000-0000-0000-0000-000000000001')
    = '2026-01-01T00:00:00Z'::timestamptz, 'published_at ignores client writes';
end $$;

-- Slug locked after first publish, even after unpublish.
select public.set_post_status('20000000-0000-0000-0000-000000000001', 'draft');
do $$ begin
  update public.case_studies set slug = 'new-slug' where id = '20000000-0000-0000-0000-000000000001';
  raise exception 'slug change after publish must fail';
exception when sqlstate 'P0001' then
  if sqlerrm not like 'Slug is locked%' then raise; end if;
end $$;

-- Invalid status.
do $$ begin
  perform public.set_post_status('20000000-0000-0000-0000-000000000002', 'live');
  raise exception 'invalid status must fail';
exception when invalid_parameter_value then null; end $$;

-- Another author's post.
do $$ begin
  perform public.set_post_status('20000000-0000-0000-0000-000000000004', 'published');
  raise exception 'publishing another author''s post must fail';
exception when insufficient_privilege then null; end $$;

-- Reader cannot change status.
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000d1', 'authenticated');
do $$ begin
  perform public.set_post_status('20000000-0000-0000-0000-000000000002', 'published');
  raise exception 'reader publish must fail';
exception when insufficient_privilege then null; end $$;

-- Admin can archive anyone's post.
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000a1', 'authenticated');
select public.set_post_status('20000000-0000-0000-0000-000000000004', 'archived');
do $$ begin
  assert (select status from public.case_studies where id = '20000000-0000-0000-0000-000000000004') = 'archived',
    'admin can archive any post';
end $$;

-- ---------------------------------------------------------------- anon
reset role;
select pg_temp.act('00000000-0000-0000-0000-0000000000b1', 'authenticated');
select public.set_post_status('20000000-0000-0000-0000-000000000001', 'published');
reset role;
select pg_temp.act(null, 'anon');
do $$ begin
  assert (select count(*) from public.case_studies where slug = 'design-tokens-v2-rollout') = 1,
    'anon reads a published post by slug';
  assert (select count(*) from public.case_studies where slug = 'design-tokens-v2-rollout-2') = 0,
    'anon cannot read a draft by slug';
end $$;
do $$ begin
  perform public.set_post_status('20000000-0000-0000-0000-000000000001', 'draft');
  raise exception 'anon must not call set_post_status';
exception when insufficient_privilege then null; end $$;
reset role;

rollback;
