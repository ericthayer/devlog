-- Baseline: copied verbatim from supabase_migrations.schema_migrations on the
-- live project (applied via the dashboard on 2026-01-21). Do not edit.

create table case_studies (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  status text check (status in ('draft', 'published', 'archived')) default 'draft',
  problem text,
  approach text,
  outcome text,
  next_steps text,
  tags text[],
  seo_metadata jsonb,
  created_at timestamptz default now()
);

create table assets (
  id uuid primary key default gen_random_uuid(),
  original_name text,
  ai_name text,
  type text,
  topic text,
  context text,
  variant text,
  version text,
  file_type text,
  url text,
  size bigint,
  case_study_id uuid references case_studies(id),
  created_at timestamptz default now()
);
