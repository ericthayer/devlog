-- One-off: promote the site owner to super_admin and hand them the posts
-- that predate author_id. Run once, after 20261130060000_lock_down_rls.sql,
-- in the SQL editor (runs as postgres, so RLS does not apply).
--
-- Replace the email below before running. It is deliberately not committed.

with owner as (
  select id from auth.users where email = 'REPLACE_WITH_OWNER_EMAIL'
),
promoted as (
  insert into public.user_roles (user_id, role, publisher_requested)
  select id, 'super_admin', false from owner
  on conflict (user_id) do update set role = 'super_admin', publisher_requested = false
  returning user_id
)
update public.case_studies c
set author_id = (select user_id from promoted)
where c.author_id is null
  and exists (select 1 from promoted);

-- Sanity check: expect exactly one super_admin and zero posts without an author.
select
  (select count(*) from public.user_roles where role = 'super_admin') as super_admins,
  (select count(*) from public.case_studies where author_id is null)  as unowned_posts;
