import { supabase } from '../utils/supabase';
import { Asset, CaseStudy, PostStatus } from '../types';
import { signAssetUrls } from './assetUrls';

/**
 * Read-only access to published posts for signed-out visitors.
 * Reads Supabase only (never localStorage or demo data). RLS limits the
 * anon role to `status = 'published'`; the explicit filter keeps signed-in
 * authors from seeing their drafts on public pages.
 */

interface AssetRow {
  id: string;
  original_name: string | null;
  ai_name: string | null;
  type: string | null;
  topic: string | null;
  context: string | null;
  variant: string | null;
  version: string | null;
  file_type: string | null;
  url: string | null;
  size: number | null;
}

export interface PublishedPostRow {
  id: string;
  title: string;
  slug: string;
  status: PostStatus;
  created_at: string;
  published_at: string | null;
  updated_at: string;
  tags: string[] | null;
  problem: string | null;
  approach: string | null;
  outcome: string | null;
  next_steps: string | null;
  seo_metadata: CaseStudy['seoMetadata'] | null;
  assets: AssetRow[] | null;
}

const mapAsset = (a: AssetRow): Asset => ({
  id: a.id,
  originalName: a.original_name ?? '',
  aiName: a.ai_name ?? a.original_name ?? '',
  type: a.type ?? '',
  topic: a.topic ?? '',
  context: a.context ?? '',
  variant: a.variant ?? '',
  version: a.version ?? '',
  fileType: a.file_type ?? '',
  url: a.url ?? '',
  size: a.size ?? 0
});

export const mapPublishedPost = (row: PublishedPostRow): CaseStudy => ({
  id: row.id,
  title: row.title,
  slug: row.slug,
  status: row.status,
  date: row.published_at ?? row.created_at,
  publishedAt: row.published_at,
  updatedAt: row.updated_at,
  tags: row.tags ?? [],
  problem: row.problem ?? '',
  approach: row.approach ?? '',
  outcome: row.outcome ?? '',
  nextSteps: row.next_steps ?? '',
  seoMetadata: row.seo_metadata ?? { title: '', description: '', keywords: [] },
  artifacts: (row.assets ?? []).map(mapAsset)
});

/**
 * The `assets` bucket is private, so stored asset URLs do not load on their own.
 * Swap them for signed URLs in one Storage request for every row on the page.
 */
const withSignedPostAssets = async (rows: PublishedPostRow[]): Promise<PublishedPostRow[]> => {
  const signed = await signAssetUrls(
    rows.flatMap((row) => (row.assets ?? []).map((asset) => asset.url ?? ''))
  );
  return rows.map((row) => ({
    ...row,
    assets: (row.assets ?? []).map((asset) =>
      asset.url ? { ...asset, url: signed.get(asset.url) ?? asset.url } : asset
    )
  }));
};

const POST_COLUMNS =
  'id, title, slug, status, created_at, published_at, updated_at, tags, problem, approach, outcome, next_steps, seo_metadata, assets(*)';

export const listPublishedPosts = async (): Promise<CaseStudy[]> => {
  const { data, error } = await supabase
    .from('case_studies')
    .select(POST_COLUMNS)
    .eq('status', 'published')
    .order('published_at', { ascending: false });

  if (error) throw error;
  const rows = await withSignedPostAssets((data ?? []) as unknown as PublishedPostRow[]);
  return rows.map(mapPublishedPost);
};

/** Returns the published post with this slug, or null when none exists. */
export const getPublishedPost = async (slug: string): Promise<CaseStudy | null> => {
  const { data, error } = await supabase
    .from('case_studies')
    .select(POST_COLUMNS)
    .eq('status', 'published')
    .eq('slug', slug)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;
  const [row] = await withSignedPostAssets([data as unknown as PublishedPostRow]);
  return mapPublishedPost(row);
};
