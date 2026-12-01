import { describe, it, expect } from 'vitest';
import { matchRoute, postPath } from '../router/routes';

describe('matchRoute', () => {
  it.each([
    ['/', { name: 'publicIndex' }],
    ['', { name: 'publicIndex' }],
    ['/studio', { name: 'studio' }],
    ['/studio/', { name: 'studio' }],
    ['/studio/anything/deeper', { name: 'studio' }],
    ['/posts/design-tokens-v2', { name: 'post', slug: 'design-tokens-v2' }],
    ['/posts/design-tokens-v2/', { name: 'post', slug: 'design-tokens-v2' }],
    ['/posts/Not_A_Slug', { name: 'notFound' }],
    ['/posts/%E0%A4%A', { name: 'notFound' }],
    ['/posts/a/b', { name: 'notFound' }],
    ['/posts', { name: 'notFound' }],
    ['/studios', { name: 'notFound' }],
    ['/random', { name: 'notFound' }]
  ])('%s', (path, expected) => {
    expect(matchRoute(path)).toEqual(expected);
  });

  it('builds post paths that round-trip', () => {
    expect(matchRoute(postPath('hello-world'))).toEqual({ name: 'post', slug: 'hello-world' });
  });
});
