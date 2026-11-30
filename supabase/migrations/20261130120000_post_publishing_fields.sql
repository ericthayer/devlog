-- Publishing fields for posts: stable public slug, first-publish date, last-edit date,
-- and a status RPC the editor calls for publish / unpublish / archive.
--
-- Rules enforced in the database (not only the UI):
--   slug          lowercase-kebab, unique, generated from the title when not given.
--                 Locked once the post has been published, so public links never break.
--   published_at  set on the first transition to 'published' and never changed after,
--                 including across unpublish / republish.
--   updated_at    set on every insert and update.
--
-- Depends on 20261130060000_lock_down_rls.sql (private.can_edit_case_study, RLS).

-- ---------------------------------------------------------------------------
-- 1. Columns (nullable until backfilled)
-- ---------------------------------------------------------------------------
alter table public.case_studies
  add column if not exists slug text,
  add column if not exists published_at timestamptz,
  add column if not exists updated_at timestamptz;

-- ---------------------------------------------------------------------------
-- 2. Slug helpers
-- ---------------------------------------------------------------------------
create or replace function private.slugify(input text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    nullif(
      trim(both '-' from left(
        trim(both '-' from regexp_replace(
          translate(
            replace(replace(replace(lower(coalesce(input, '')), 'ß', 'ss'), 'æ', 'ae'), 'œ', 'oe'),
            'àáâãäåāăąçćčďđèéêëēėęěìíîïīįñńňòóôõöøōőùúûüūůűųýÿžźżśšşłřţť',
            'aaaaaaaaacccddeeeeeeeeiiiiiinnnoooooooouuuuuuuuyyzzzssslrtt'
          ),
          '[^a-z0-9]+', '-', 'g'
        )),
        80
      )),
      ''
    ),
    'post'
  );
$$;

-- SECURITY DEFINER so uniqueness is checked against every post, including
-- other authors' drafts that the caller cannot see under RLS.
create or replace function private.unique_slug(base text, self_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  candidate text := base;
  n int := 1;
begin
  while exists (
    select 1 from public.case_studies c
    where c.slug = candidate and c.id is distinct from self_id
  ) loop
    n := n + 1;
    candidate := base || '-' || n;
  end loop;
  return candidate;
end;
$$;

revoke all on function private.slugify(text), private.unique_slug(text, uuid) from public;
grant execute on function private.slugify(text), private.unique_slug(text, uuid)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Backfill existing rows (oldest first keeps the un-suffixed slug)
-- ---------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select id, title from public.case_studies where slug is null order by created_at, id
  loop
    update public.case_studies
      set slug = private.unique_slug(private.slugify(r.title), r.id)
      where id = r.id;
  end loop;
end $$;

update public.case_studies
  set published_at = coalesce(created_at, now())
  where status = 'published' and published_at is null;

update public.case_studies
  set updated_at = coalesce(created_at, now())
  where updated_at is null;

alter table public.case_studies
  alter column slug set not null,
  alter column updated_at set not null,
  alter column updated_at set default now();

alter table public.case_studies
  drop constraint if exists case_studies_slug_key,
  add constraint case_studies_slug_key unique (slug);

alter table public.case_studies
  drop constraint if exists case_studies_slug_format,
  add constraint case_studies_slug_format
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 90);

create index if not exists case_studies_published_at_idx
  on public.case_studies (published_at desc)
  where status = 'published';

-- ---------------------------------------------------------------------------
-- 4. Trigger: slug generation + lock, published_at, updated_at
-- ---------------------------------------------------------------------------
create or replace function private.case_studies_publishing_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.slug := private.unique_slug(
      private.slugify(coalesce(nullif(trim(new.slug), ''), new.title)),
      new.id
    );
    new.published_at := case when new.status = 'published' then now() end;
  else
    if new.slug is null or trim(new.slug) = '' then
      new.slug := old.slug;
    elsif new.slug is distinct from old.slug then
      if old.published_at is not null then
        raise exception 'Slug is locked after the first publish (post %)', old.id
          using errcode = 'P0001', hint = 'Published URLs must stay stable.';
      end if;
      new.slug := private.unique_slug(private.slugify(new.slug), new.id);
    end if;

    new.published_at := coalesce(
      old.published_at,
      case when new.status = 'published' then now() end
    );
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists case_studies_publishing_fields on public.case_studies;
create trigger case_studies_publishing_fields
  before insert or update on public.case_studies
  for each row execute function private.case_studies_publishing_fields();

-- ---------------------------------------------------------------------------
-- 5. RPC: set_post_status
-- ---------------------------------------------------------------------------
-- SECURITY INVOKER: the update still runs under the caller's RLS. The explicit
-- check only turns a silent zero-row update into a clear error.
create or replace function public.set_post_status(p_id uuid, p_status text)
returns public.case_studies
language plpgsql
security invoker
set search_path = ''
as $$
declare
  result public.case_studies;
begin
  if p_status is null or p_status not in ('draft', 'published', 'archived') then
    raise exception 'Invalid status: %', p_status using errcode = '22023';
  end if;

  if not private.can_edit_case_study(p_id) then
    raise exception 'Not allowed to change this post' using errcode = '42501';
  end if;

  if p_status = 'published' and exists (
    select 1 from public.case_studies c
    where c.id = p_id and coalesce(trim(c.title), '') = ''
  ) then
    raise exception 'A post needs a title before it can be published' using errcode = '23514';
  end if;

  update public.case_studies
    set status = p_status
    where id = p_id
    returning * into result;

  if result.id is null then
    raise exception 'Post not found: %', p_id using errcode = 'P0002';
  end if;

  return result;
end;
$$;

revoke all on function public.set_post_status(uuid, text) from public, anon;
grant execute on function public.set_post_status(uuid, text) to authenticated;
