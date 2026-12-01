import { describe, it, expect, vi, beforeEach } from 'vitest';

const rpc = vi.fn();
vi.mock('../utils/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

import { setPostStatus } from '../services/dbService';

describe('setPostStatus', () => {
  beforeEach(() => rpc.mockReset());

  it('calls the set_post_status RPC and maps the row to app fields', async () => {
    rpc.mockResolvedValue({
      data: {
        id: 'abc',
        status: 'published',
        slug: 'design-tokens-v2',
        published_at: '2026-11-30T12:00:00Z',
        updated_at: '2026-11-30T12:00:00Z'
      },
      error: null
    });

    const result = await setPostStatus('abc', 'published');

    expect(rpc).toHaveBeenCalledWith('set_post_status', { p_id: 'abc', p_status: 'published' });
    expect(result).toEqual({
      id: 'abc',
      status: 'published',
      slug: 'design-tokens-v2',
      publishedAt: '2026-11-30T12:00:00Z',
      updatedAt: '2026-11-30T12:00:00Z'
    });
  });

  it('throws the database error', async () => {
    const dbError = { message: 'Not allowed to change this post', code: '42501' };
    rpc.mockResolvedValue({ data: null, error: dbError });

    await expect(setPostStatus('abc', 'draft')).rejects.toBe(dbError);
  });
});
