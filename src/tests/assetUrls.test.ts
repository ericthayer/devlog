import { describe, it, expect, vi, beforeEach } from 'vitest';

const PROJECT = 'https://proj.supabase.co';
const createSignedUrls = vi.fn();

vi.mock('../utils/supabase', () => ({
  supabase: {
    storage: {
      from: () => ({
        createSignedUrls: (...args: unknown[]) => createSignedUrls(...args),
        getPublicUrl: (path: string) => ({
          data: { publicUrl: encodeURI(`${PROJECT}/storage/v1/object/public/assets/${path}`) }
        })
      })
    }
  }
}));

vi.stubEnv('VITE_SUPABASE_URL', PROJECT);

import {
  assetPathFromUrl,
  signAssetUrls,
  toStoredAssetUrl,
  SIGNED_URL_TTL_SECONDS
} from '../services/assetUrls';

const POST = '6f1c2d3e-0000-4000-8000-000000000001';
const stored = (file: string): string =>
  encodeURI(`${PROJECT}/storage/v1/object/public/assets/${POST}/${file}`);
const signed = (file: string): string =>
  encodeURI(`${PROJECT}/storage/v1/object/sign/assets/${POST}/${file}`) + '?token=abc';

describe('assetPathFromUrl', () => {
  it('reads the object path from public, signed and authenticated URLs', () => {
    expect(assetPathFromUrl(stored('hero.png'), PROJECT)).toBe(`${POST}/hero.png`);
    expect(assetPathFromUrl(signed('hero.png'), PROJECT)).toBe(`${POST}/hero.png`);
    expect(
      assetPathFromUrl(`${PROJECT}/storage/v1/object/authenticated/assets/${POST}/hero.png`, PROJECT)
    ).toBe(`${POST}/hero.png`);
  });

  it('decodes file names that storage-js encoded', () => {
    expect(assetPathFromUrl(stored('hero shot.png'), PROJECT)).toBe(`${POST}/hero shot.png`);
  });

  it('ignores blob:, third-party, other-project and other-bucket URLs', () => {
    expect(assetPathFromUrl('blob:http://localhost/abc', PROJECT)).toBeNull();
    expect(assetPathFromUrl('https://assets.codepen.io/1/x.png', PROJECT)).toBeNull();
    expect(assetPathFromUrl(`https://other.supabase.co/storage/v1/object/public/assets/${POST}/x.png`, PROJECT)).toBeNull();
    expect(assetPathFromUrl(`${PROJECT}/storage/v1/object/public/avatars/x.png`, PROJECT)).toBeNull();
    expect(assetPathFromUrl('not a url', PROJECT)).toBeNull();
  });
});

describe('toStoredAssetUrl', () => {
  it('turns a signed URL back into the canonical stored URL', () => {
    expect(toStoredAssetUrl(signed('hero shot.png'))).toBe(stored('hero shot.png'));
  });

  it('leaves blob: and external URLs unchanged', () => {
    expect(toStoredAssetUrl('blob:http://localhost/abc')).toBe('blob:http://localhost/abc');
    expect(toStoredAssetUrl('https://example.com/v.mp4')).toBe('https://example.com/v.mp4');
  });
});

describe('signAssetUrls', () => {
  beforeEach(() => createSignedUrls.mockReset());

  it('signs bucket files in one request and passes other URLs through', async () => {
    createSignedUrls.mockResolvedValue({
      data: [
        { path: `${POST}/a.png`, signedUrl: signed('a.png'), error: null },
        { path: `${POST}/b.png`, signedUrl: null, error: 'Either the object does not exist or you do not have access to it' }
      ],
      error: null
    });

    const external = 'https://example.com/v.mp4';
    const map = await signAssetUrls([stored('a.png'), stored('b.png'), external, stored('a.png')]);

    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    expect(createSignedUrls).toHaveBeenCalledWith([`${POST}/a.png`, `${POST}/b.png`], SIGNED_URL_TTL_SECONDS);
    expect(map.get(stored('a.png'))).toBe(signed('a.png'));
    expect(map.get(stored('b.png'))).toBe(stored('b.png'));
    expect(map.get(external)).toBe(external);
  });

  it('skips the request when nothing is in the bucket', async () => {
    const map = await signAssetUrls(['https://example.com/v.mp4']);
    expect(createSignedUrls).not.toHaveBeenCalled();
    expect(map.get('https://example.com/v.mp4')).toBe('https://example.com/v.mp4');
  });

  it('keeps stored URLs when signing fails outright', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    createSignedUrls.mockResolvedValue({ data: null, error: { message: 'boom' } });

    const map = await signAssetUrls([stored('a.png')]);

    expect(map.get(stored('a.png'))).toBe(stored('a.png'));
    warn.mockRestore();
  });
});
