/**
 * Route table for the app. Public pages live at `/` and `/posts/:slug`;
 * the signed-in authoring app lives under `/studio`.
 */
export type Route =
  | { name: 'publicIndex' }
  | { name: 'post'; slug: string }
  | { name: 'studio' }
  | { name: 'notFound' };

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const STUDIO_PATH = '/studio';

export const postPath = (slug: string): string => `/posts/${encodeURIComponent(slug)}`;

/** Maps a pathname to a route. Trailing slashes are ignored. */
export const matchRoute = (pathname: string): Route => {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;

  if (path === '' || path === '/') return { name: 'publicIndex' };
  if (path === STUDIO_PATH || path.startsWith(`${STUDIO_PATH}/`)) return { name: 'studio' };

  const post = /^\/posts\/([^/]+)$/.exec(path);
  if (post) {
    let slug: string;
    try {
      slug = decodeURIComponent(post[1]);
    } catch {
      return { name: 'notFound' };
    }
    return SLUG_PATTERN.test(slug) ? { name: 'post', slug } : { name: 'notFound' };
  }

  return { name: 'notFound' };
};
