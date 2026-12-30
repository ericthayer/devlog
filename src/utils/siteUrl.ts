/**
 * Absolute base URL used for Supabase auth redirects (email confirmation, OAuth).
 *
 * Prefers the explicit VITE_SITE_URL build var so emails always point at the
 * canonical production host, and falls back to the current origin (covers
 * local dev and Netlify deploy previews). Supabase only honors this value if it
 * matches an entry in Auth > URL Configuration > Redirect URLs; otherwise it
 * falls back to the project's Site URL.
 */
export const getSiteUrl = (): string => {
  const configured = import.meta.env.VITE_SITE_URL?.trim();
  const base = configured || window.location.origin;
  return base.endsWith('/') ? base : `${base}/`;
};

/** Where auth emails and OAuth return to: the signed-in studio, not the public feed. */
export const getStudioUrl = (): string => `${getSiteUrl()}studio`;
