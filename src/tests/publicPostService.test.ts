import { describe, it, expect, vi, beforeEach } from 'vitest';

const calls: Array<[string, unknown[]]> = [];
let result: { data: unknown; error: unknown } = { data: null, error: null };

const builder = {
  select: (...a: unknown[]) => { calls.push(['select', a]); return builder; },
  eq: (...a: unknown[]) => { calls.push(['eq', a]); return builder; },
  order: (...a: unknown[]) => { calls.push(['order', a]); return Promise.resolve(result); },
  maybeSingle: () => { calls.push(['maybeSingle', []]); return Promise.resolve(result); }
};

vi.mock('../utils/supabase', () => ({
  supabase: { from: (t: string) => { calls.push(['from', [t]]); return builder; } }
}));

const signAssetUrls = vi.fn(async (urls: readonly string[]) =>
  new Map(urls.map((u) => [u, `${u}?token=signed`]))
);
vi.mock('../services/assetUrls', () => ({ signAssetUrls: (urls: readonly string[]) => signAssetUrls(urls) }));

import { getPublishedPost, listPublishedPosts } from '../services/publicPostService';

const row = {
  id: 'p1', title: 'Hello', slug: 'hello', status: 'published',
  created_at: '2026-01-01T00:00:00Z', published_at: '2026-01-02T00:00:00Z', updated_at: '2026-01-03T00:00:00Z',
  tags: ['ux'], problem: 'p', approach: 'a', outcome: 'o', next_steps: 'n',
  seo_metadata: { title: 'T', description: 'D', keywords: ['k'] },
  assets: [{ id: 'a1', original_name: 'x.png', ai_name: 'ai-x', type: 'img', topic: 't', context: 'c',
    variant: 'v', version: '1', file_type: 'png', url: 'https://cdn/x.png', size: 10 }]
};

describe('publicPostService', () => {
  beforeEach(() => { calls.length = 0; });

  it('lists only published posts, newest publish first, mapped to CaseStudy', async () => {
    result = { data: [row], error: null };
    const posts = await listPublishedPosts();
    expect(calls).toContainEqual(['eq', ['status', 'published']]);
    expect(calls).toContainEqual(['order', ['published_at', { ascending: false }]]);
    expect(posts[0]).toMatchObject({
      slug: 'hello', date: '2026-01-02T00:00:00Z', publishedAt: '2026-01-02T00:00:00Z', nextSteps: 'n'
    });
    expect(posts[0].artifacts[0]).toMatchObject({ aiName: 'ai-x', fileType: 'png', url: 'https://cdn/x.png?token=signed' });
    expect(signAssetUrls).toHaveBeenCalledWith(['https://cdn/x.png']);
  });

  it('signs asset URLs on a single post', async () => {
    result = { data: row, error: null };
    const post = await getPublishedPost('hello');
    expect(post?.artifacts[0].url).toBe('https://cdn/x.png?token=signed');
  });

  it('gets one published post by slug and returns null when missing', async () => {
    result = { data: null, error: null };
    expect(await getPublishedPost('missing')).toBeNull();
    expect(calls).toContainEqual(['eq', ['status', 'published']]);
    expect(calls).toContainEqual(['eq', ['slug', 'missing']]);
  });

  it('throws database errors', async () => {
    result = { data: null, error: { message: 'boom' } };
    await expect(getPublishedPost('x')).rejects.toEqual({ message: 'boom' });
  });
});
