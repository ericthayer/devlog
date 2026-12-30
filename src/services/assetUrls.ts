import { supabase } from '../utils/supabase';

/**
 * The `assets` bucket is private (migration 20261201060000). Files load through
 * signed URLs, and Storage RLS only signs files whose post the caller can read:
 * published posts for everyone, drafts for their author and super_admin.
 *
 * `assets.url` in the database keeps the canonical public-form URL
 * (`.../object/public/assets/<post_id>/<file>`) as a stable locator. It does not
 * load on its own. Resolve it with `signAssetUrls` before rendering, and run
 * anything coming back from the UI through `toStoredAssetUrl` before saving so a
 * short-lived signed URL is never persisted.
 */
export const ASSET_BUCKET = 'assets';

/** 12 hours: long enough for an editing session, short enough that a shared draft link dies the same day. */
export const SIGNED_URL_TTL_SECONDS = 60 * 60 * 12;

const STORAGE_OBJECT_PATH = new RegExp(
  `/storage/v1/object/(?:public|sign|authenticated)/${ASSET_BUCKET}/([^?#]+)`
);

/**
 * Returns the object path (`<post_id>/<file>`) for a URL that points at this
 * project's `assets` bucket in any of its forms (public, signed, authenticated).
 * Returns null for blob:, data: and third-party URLs, which pass through untouched.
 */
export const assetPathFromUrl = (url: string, projectUrl: string): string | null => {
  let parsed: URL;
  let project: URL;
  try {
    parsed = new URL(url);
    project = new URL(projectUrl);
  } catch {
    return null;
  }
  if (parsed.origin !== project.origin) return null;

  const match = STORAGE_OBJECT_PATH.exec(parsed.pathname);
  if (!match) return null;

  try {
    // storage-js builds URLs with encodeURI, so decodeURI is the exact inverse.
    return decodeURI(match[1]);
  } catch {
    return match[1];
  }
};

const projectUrl = (): string => import.meta.env.VITE_SUPABASE_URL as string;

/** Canonical, non-expiring locator stored in `assets.url` for a bucket file. */
export const storedUrlForPath = (path: string): string =>
  supabase.storage.from(ASSET_BUCKET).getPublicUrl(path).data.publicUrl;

/** Normalises a URL from UI state to what belongs in `assets.url`. */
export const toStoredAssetUrl = (url: string): string => {
  if (!url) return url;
  const path = assetPathFromUrl(url, projectUrl());
  return path ? storedUrlForPath(path) : url;
};

/**
 * Resolves stored asset URLs to signed URLs in one Storage request.
 * Returns a map keyed by the input URL. URLs outside the bucket map to
 * themselves. A file the caller may not read (or that is missing) keeps its
 * stored URL, so the UI shows a broken media slot instead of failing the load.
 */
export const signAssetUrls = async (urls: readonly string[]): Promise<Map<string, string>> => {
  const resolved = new Map<string, string>();
  const pathByUrl = new Map<string, string>();

  for (const url of urls) {
    if (!url || resolved.has(url) || pathByUrl.has(url)) continue;
    const path = assetPathFromUrl(url, projectUrl());
    if (path) pathByUrl.set(url, path);
    else resolved.set(url, url);
  }

  if (pathByUrl.size === 0) return resolved;

  const paths = [...new Set(pathByUrl.values())];
  const { data, error } = await supabase.storage
    .from(ASSET_BUCKET)
    .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);

  const signedByPath = new Map<string, string>();
  if (error) {
    console.warn('Could not sign asset URLs', error);
  } else {
    for (const item of data ?? []) {
      if (item.path && item.signedUrl && !item.error) signedByPath.set(item.path, item.signedUrl);
    }
  }

  for (const [url, path] of pathByUrl) {
    resolved.set(url, signedByPath.get(path) ?? url);
  }
  return resolved;
};

/** Returns copies of the rows with `url` swapped for a signed URL. */
export const withSignedAssetUrls = async <T extends { url?: string | null }>(
  rows: readonly T[]
): Promise<T[]> => {
  const map = await signAssetUrls(rows.map((row) => row.url ?? '').filter(Boolean));
  return rows.map((row) => (row.url ? { ...row, url: map.get(row.url) ?? row.url } : { ...row }));
};
