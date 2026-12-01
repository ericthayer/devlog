-- Lock down Row Level Security for posts, assets, roles and storage.
--
-- Access model after this migration:
--   case_studies  anon: read published.  signed-in: read published + own + (admin) all.
--                 write: publishers on their own posts, super_admin on any post.
--   assets        readable when the parent post is readable; writable when the
--                 parent post is writable.
--   user_roles    users read their own row; self-insert only as 'reader'.
--                 Only super_admin can read all rows, change roles, or delete.
--   storage       'assets' bucket stays public for CDN delivery (public URLs).
--                 Listing and writes require a signed-in publisher who owns the
--                 post named by the first path segment (<case_study_id>/<file>).
--
-- Role checks are SECURITY DEFINER helpers in a non-exposed `private` schema.
-- They fail closed (no role row => false) and avoid recursive RLS on user_roles.
-- Every DROP is IF EXISTS so this applies cleanly to both the live project
-- (which has extra dashboard-made policies) and a fresh DB built from the
-- baseline migrations.

-- ---------------------------------------------------------------------------
-- 0. Post ownership. Existing rows get NULL (visible/editable to super_admin
--    only while unpublished); supabase/scripts/bootstrap_super_admin.sql
--    assigns them to the owner.
-- ---------------------------------------------------------------------------
alter table public.case_studies
  add column if not exists author_id uuid
    references auth.users (id) on delete set null
    default auth.uid();

create index if not exists case_studies_author_id_idx on public.case_studies (author_id);
create index if not exists case_studies_status_idx on public.case_studies (status);

-- ---------------------------------------------------------------------------
-- 1. Helpers
-- ---------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;

create or replace function private.current_app_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select ur.role from public.user_roles ur where ur.user_id = auth.uid();
$$;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.current_app_role() = 'super_admin', false);
$$;

create or replace function private.is_publisher()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.current_app_role() in ('publisher', 'super_admin'), false);
$$;

-- True when the caller may write the given post (and therefore its assets/files).
create or replace function private.can_edit_case_study(cs_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    private.is_admin()
    or (
      private.is_publisher()
      and exists (
        select 1 from public.case_studies c
        where c.id = cs_id and c.author_id = auth.uid()
      )
    ),
    false
  );
$$;

-- Storage paths are '<case_study_id>/<file>'. Non-UUID folders are admin-only.
create or replace function private.can_edit_asset_path(object_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  folder text := split_part(object_name, '/', 1);
begin
  if folder ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return private.can_edit_case_study(folder::uuid);
  end if;
  return private.is_admin();
end;
$$;

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Table privileges (RLS does not govern TRUNCATE/TRIGGER/REFERENCES)
-- ---------------------------------------------------------------------------
revoke truncate, trigger, references on public.case_studies, public.assets, public.user_roles
  from anon, authenticated;
revoke insert, update, delete on public.case_studies, public.assets, public.user_roles
  from anon;

-- Admin-only RPC: no reason for anon to call it.
revoke execute on function public.get_all_users_with_emails() from public, anon;
grant execute on function public.get_all_users_with_emails() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. case_studies
-- ---------------------------------------------------------------------------
alter table public.case_studies enable row level security;

drop policy if exists "Enable read access for all users" on public.case_studies;
drop policy if exists "Enable insert for authenticated users only" on public.case_studies;
drop policy if exists "Publishers can insert case studies" on public.case_studies;
drop policy if exists "Publishers can update case studies" on public.case_studies;
drop policy if exists "Publishers can delete case studies" on public.case_studies;
drop policy if exists "Users can view case studies" on public.case_studies;

create policy "case_studies: anon reads published"
  on public.case_studies for select to anon
  using (status = 'published');

create policy "case_studies: users read published, own, or all if admin"
  on public.case_studies for select to authenticated
  using (
    status = 'published'
    or author_id = (select auth.uid())
    or (select private.is_admin())
  );

create policy "case_studies: publishers insert as themselves"
  on public.case_studies for insert to authenticated
  with check (
    (select private.is_publisher())
    and author_id = (select auth.uid())
  );

create policy "case_studies: authors or admin update"
  on public.case_studies for update to authenticated
  using (
    (select private.is_admin())
    or ((select private.is_publisher()) and author_id = (select auth.uid()))
  )
  with check (
    (select private.is_admin())
    or ((select private.is_publisher()) and author_id = (select auth.uid()))
  );

create policy "case_studies: authors or admin delete"
  on public.case_studies for delete to authenticated
  using (
    (select private.is_admin())
    or ((select private.is_publisher()) and author_id = (select auth.uid()))
  );

-- ---------------------------------------------------------------------------
-- 4. assets (inherit from parent post)
-- ---------------------------------------------------------------------------
create index if not exists assets_case_study_id_idx on public.assets (case_study_id);

alter table public.assets enable row level security;

drop policy if exists "Enable read access for all users" on public.assets;
drop policy if exists "Enable insert for authenticated users only" on public.assets;
drop policy if exists "Publishers can insert assets" on public.assets;
drop policy if exists "Publishers can update assets" on public.assets;
drop policy if exists "Publishers can delete assets" on public.assets;
drop policy if exists "Users can view assets" on public.assets;

-- The subquery runs under the caller's case_studies RLS, so an asset is
-- visible exactly when its parent post is.
create policy "assets: readable when parent post is readable"
  on public.assets for select to anon, authenticated
  using (
    exists (select 1 from public.case_studies c where c.id = assets.case_study_id)
  );

create policy "assets: insert on editable posts"
  on public.assets for insert to authenticated
  with check (private.can_edit_case_study(case_study_id));

create policy "assets: update on editable posts"
  on public.assets for update to authenticated
  using (private.can_edit_case_study(case_study_id))
  with check (private.can_edit_case_study(case_study_id));

create policy "assets: delete on editable posts"
  on public.assets for delete to authenticated
  using (private.can_edit_case_study(case_study_id));

-- ---------------------------------------------------------------------------
-- 5. user_roles
-- ---------------------------------------------------------------------------
alter table public.user_roles enable row level security;

drop policy if exists "Enable read access for all users" on public.user_roles;
drop policy if exists "Enable delete for users based on user_id" on public.user_roles;
drop policy if exists "Enable insert for users based on user_id" on public.user_roles;
drop policy if exists "Users can insert own role" on public.user_roles;
drop policy if exists "Users can view own role" on public.user_roles;
drop policy if exists "super_admins_view_all_users" on public.user_roles;
drop policy if exists "users_view_own_role" on public.user_roles;

create policy "user_roles: read own or all if admin"
  on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));

-- Sign-up / first OAuth login creates a reader row. Requesting publisher is
-- allowed (publisher_requested); granting it is admin-only.
create policy "user_roles: self-insert as reader only"
  on public.user_roles for insert to authenticated
  with check (user_id = (select auth.uid()) and role = 'reader');

create policy "user_roles: admin inserts any"
  on public.user_roles for insert to authenticated
  with check ((select private.is_admin()));

create policy "user_roles: admin updates"
  on public.user_roles for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create policy "user_roles: admin deletes"
  on public.user_roles for delete to authenticated
  using ((select private.is_admin()));

-- ---------------------------------------------------------------------------
-- 6. storage.objects for the 'assets' bucket
-- ---------------------------------------------------------------------------
-- Bucket stays public: files are served by public URL without hitting RLS.
-- These policies govern the API (list/upload/overwrite/delete) only.
drop policy if exists "Public Access" on storage.objects;
drop policy if exists "Allow Uploads" on storage.objects;
drop policy if exists "Allow Updates" on storage.objects;
drop policy if exists "Upload" on storage.objects;
drop policy if exists "Update" on storage.objects;

-- SELECT is required for upload with upsert: true.
create policy "assets bucket: editors read own post files"
  on storage.objects for select to authenticated
  using (bucket_id = 'assets' and private.can_edit_asset_path(name));

create policy "assets bucket: editors upload to own posts"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'assets' and private.can_edit_asset_path(name));

create policy "assets bucket: editors overwrite own post files"
  on storage.objects for update to authenticated
  using (bucket_id = 'assets' and private.can_edit_asset_path(name))
  with check (bucket_id = 'assets' and private.can_edit_asset_path(name));

create policy "assets bucket: editors delete own post files"
  on storage.objects for delete to authenticated
  using (bucket_id = 'assets' and private.can_edit_asset_path(name));
