-- Baseline: copied verbatim from the live project's migration history. Do not edit.
-- The permissive policies below are replaced by 20261130060000_lock_down_rls.sql.

-- Create the 'assets' bucket if it doesn't exist
insert into storage.buckets (id, name, public)
values ('assets', 'assets', true)
on conflict (id) do nothing;

-- Set up RLS policies for the 'assets' bucket

-- 1. Allow public read access to all files in the bucket
create policy "Public Access"
  on storage.objects for select
  using ( bucket_id = 'assets' );

-- 2. Allow authenticated (and anon for now, for simplicity of the prototype) uploads
-- In a real app, we might restrict this to authenticated users only.
create policy "Allow Uploads"
  on storage.objects for insert
  with check ( bucket_id = 'assets' );

-- 3. Allow updates (e.g. overwriting)
create policy "Allow Updates"
  on storage.objects for update
  with check ( bucket_id = 'assets' );
