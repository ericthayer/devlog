-- Make the 'assets' storage bucket private so draft images are not reachable by URL.
--
-- Before: the bucket was public. RLS hid draft rows, but anyone holding a file's
-- /object/public/assets/<post_id>/<file> URL could still load it.
--
-- After:
--   bucket        private. Files load only through short-lived signed URLs.
--   read (SELECT) a caller may read/sign a file exactly when they can read its
--                 post under public.case_studies RLS: everyone for published
--                 posts, the author for their own drafts/archived, super_admin
--                 for all. Unpublishing a post revokes new signed URLs at once;
--                 URLs already issued expire on their own (client asks for 12h).
--   write         unchanged from 20261130060000 (editors of the post only).
--
-- assets.url keeps the canonical public-form URL. The client treats it as a stable
-- locator, parses the object path from it and asks Storage for a signed URL.
-- That means no data migration, and rollback is `update storage.buckets set
-- public = true where id = 'assets'`.
--
-- Depends on 20261130060000_lock_down_rls.sql.

-- ---------------------------------------------------------------------------
-- 1. Helper: post id from an object path '<case_study_id>/<file>'.
--    NULL for non-UUID folders, so the cast never raises inside a policy.
-- ---------------------------------------------------------------------------
create or replace function private.asset_path_post_id(object_name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when split_part(object_name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then split_part(object_name, '/', 1)::uuid
  end;
$$;

revoke all on function private.asset_path_post_id(text) from public;
grant execute on function private.asset_path_post_id(text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Read policy. The subquery runs under the caller's case_studies RLS (no
--    SECURITY DEFINER), so file visibility follows post visibility exactly,
--    the same way the public.assets read policy does.
--    Non-UUID folders stay covered only by the existing editors policy (admin).
-- ---------------------------------------------------------------------------
drop policy if exists "assets bucket: read files of readable posts" on storage.objects;

create policy "assets bucket: read files of readable posts"
  on storage.objects for select to anon, authenticated
  using (
    bucket_id = 'assets'
    and exists (
      select 1 from public.case_studies c
      where c.id = private.asset_path_post_id(storage.objects.name)
    )
  );

-- ---------------------------------------------------------------------------
-- 3. Close the public URL path.
-- ---------------------------------------------------------------------------
update storage.buckets set public = false where id = 'assets';
