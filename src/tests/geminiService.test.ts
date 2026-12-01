import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Asset } from '../types';

const invoke = vi.fn();

// The service talks only to the Supabase Edge Function; never to Gemini directly.
vi.mock('../utils/supabase', () => ({
  supabase: { functions: { invoke: (...args: unknown[]) => invoke(...args) } },
}));

const { analyzeAsset, generateCaseStudy } = await import('../services/geminiService');

const asset: Asset = {
  id: '1',
  originalName: 'wireframe.png',
  aiName: 'auth-wireframe-mobile-dark-v2.png',
  type: 'wireframe',
  topic: 'auth',
  context: 'mobile',
  variant: 'dark',
  version: 'v2',
  fileType: 'png',
  url: 'blob:test',
  size: 1024,
};

describe('geminiService', () => {
  beforeEach(() => invoke.mockReset());

  describe('analyzeAsset', () => {
    it('sends the file as base64 to the gemini function and returns metadata', async () => {
      const metadata = { topic: 'auth', type: 'wireframe', context: 'mobile', variant: 'dark', version: 'v2' };
      invoke.mockResolvedValue({ data: metadata, error: null });
      const file = new File(['test content'], 'test.png', { type: 'image/png' });

      const result = await analyzeAsset(file, 'image/png', false);

      expect(result).toEqual(metadata);
      expect(invoke).toHaveBeenCalledWith('gemini', {
        body: { action: 'analyzeAsset', data: btoa('test content'), mimeType: 'image/png', useThinking: false },
      });
    });

    it('surfaces the error message returned by the function', async () => {
      const context = new Response(JSON.stringify({ error: 'Publisher role required' }), { status: 403 });
      invoke.mockResolvedValue({ data: null, error: { message: 'non-2xx', context } });
      const file = new File(['x'], 'x.png', { type: 'image/png' });

      await expect(analyzeAsset(file, 'image/png')).rejects.toThrow('Publisher role required');
    });
  });

  describe('generateCaseStudy', () => {
    it('sends only asset summaries, not file URLs or blobs', async () => {
      invoke.mockResolvedValue({ data: { title: 'Auth flow' }, error: null });

      const result = await generateCaseStudy([asset], 'Test context', false);

      expect(result).toEqual({ title: 'Auth flow' });
      expect(invoke).toHaveBeenCalledWith('gemini', {
        body: {
          action: 'generateCaseStudy',
          assets: [{ aiName: asset.aiName, topic: 'auth', context: 'mobile' }],
          contextPrompt: 'Test context',
          useThinking: false,
        },
      });
    });

    it('falls back to a generic message when the function gives none', async () => {
      invoke.mockResolvedValue({ data: null, error: { message: 'Failed to send a request' } });

      await expect(generateCaseStudy([asset], 'ctx')).rejects.toThrow('Failed to synthesize case study content');
    });
  });
});
