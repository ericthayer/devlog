# SPEC: Post publishing

Plan doc: https://claude.ai/artifact/QaWGtucHfUFcF71K9tqwKq (approved by Eric 2026-11-30).

## Intent

Posts (case studies) need public, signed-out URLs, a reversible draft / published / archived workflow, and crawler-visible SEO. Today "published" is only a label: there are no URLs, publishing is one-way, and crawlers see one static `<title>`.

## Phases (one PR each)

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Data model: `slug`, `published_at`, `updated_at`, trigger, `set_post_status` RPC | Done (#13), live 2026-12-01 |
| 2 | Routes `/`, `/posts/:slug`, `/studio/*`; public pages read Supabase only; Netlify SPA fallback; 404 | In review |
| 3 | Editor: Publish / Unpublish / Archive with confirm, pre-publish checklist, draft preview, live URL | Planned |
| 4 | Netlify Edge Function: meta, canonical, OG/Twitter, JSON-LD; `sitemap.xml`, `rss.xml`; `robots.txt` | Planned |
| 5 | Optional generated 1200×630 OG images | Planned |

## Phase 1: data model

Depends on `20261130060000_lock_down_rls.sql` (PR #11): anon reads `status = 'published'` only; helpers `private.is_publisher()`, `private.can_edit_case_study(uuid)`.

### Columns on `public.case_studies`

| Column | Type | Rule |
| --- | --- | --- |
| `slug` | `text not null unique` | `^[a-z0-9]+(-[a-z0-9]+)*$`, ≤ 90 chars. Generated from the title on insert (Latin accents folded, max 80 chars, `post` fallback, `-2`, `-3` suffix on collision). Editable while the post has never been published; locked once `published_at` is set. A blank slug in an update keeps the old one. |
| `published_at` | `timestamptz null` | Set by the trigger on the first transition to `published`. Never changes afterwards, including across unpublish / republish. Client writes are ignored. |
| `updated_at` | `timestamptz not null default now()` | Set by the trigger on every insert and update. |

Backfill: slugs from titles, oldest post keeps the un-suffixed slug; `published_at = created_at` for published rows; `updated_at = created_at`.

### RPC `public.set_post_status(p_id uuid, p_status text) returns case_studies`

- `SECURITY INVOKER`: the update runs under the caller's RLS.
- Errors: `22023` invalid status, `42501` caller cannot edit the post, `23514` publishing a post with a blank title, `P0002` post not found.
- Executable by `authenticated` only.

### Client

- `CaseStudy` gains optional `slug`, `publishedAt`, `updatedAt` (optional because local/demo posts have none).
- `dbService.setPostStatus(id, status)` wraps the RPC and maps snake_case to camelCase.
- `saveCaseStudy` does not send `slug`, so editor saves never touch it.
- No UI changes in this phase.

### Verification

- `supabase/tests/post_publishing.test.sql`: slug generation, collisions across RLS-hidden drafts, slug lock, `published_at` immutability, RPC permissions for author / other publisher / reader / admin / anon. Rolls back.
- `src/tests/dbService.setPostStatus.test.ts`: RPC call shape and mapping.

## Phase 2: routes and public pages

### Routes (`src/router/routes.ts`)

| Path | Route | Renders |
| --- | --- | --- |
| `/` | `publicIndex` | `PublicLayout` + `PublicIndexView` (feed of published posts, newest publish first) |
| `/posts/:slug` | `post` | `PublicLayout` + `PublicPostView` (read-only `ArticleView`) |
| `/studio`, `/studio/*` | `studio` | `AuthProvider` + existing `App` (lazy-loaded chunk) |
| anything else, or a slug that fails the slug format | `notFound` | `PublicLayout` + `NotFoundView` |

- Router: `useRoute()` (History API via `useSyncExternalStore`), `navigate(to)`, `<Link to>` rendering a real `<a href>`; plain left click navigates in-app, modified clicks open normally. No new dependency.
- Netlify: `public/_redirects` rewrites `/*` to `/index.html` (200) so deep links and reloads work. Unknown paths render the 404 view with HTTP 200 until the phase 4 edge function can return a real 404.

### Data

- `publicPostService.listPublishedPosts()` and `getPublishedPost(slug)` read Supabase only, always filtered to `status = 'published'` (so a signed-in author never sees drafts on public pages). Never localStorage or demo data.
- A draft or archived slug returns `null` and renders the 404 view.
- Public `date` = `published_at` (falls back to `created_at`).

### UI reuse (no visual changes)

- `TimelineView`: optional `getStudyHref` (card titles become links) and `showStatusFilter` (default `true`; public feed hides it).
- `ArticleView`: `onEdit` / `onPublish` optional; the edit/publish bar is hidden when either is absent.
- `PublicLayout`: brand link home, quiet `Studio_Sign_In` link in the footer. Uses existing brutalist tokens.

### Auth

- Email confirmation and OAuth now return to `/studio` (`getStudioUrl()`). Supabase Auth > Redirect URLs must allow it (e.g. `https://thayer-devlog.netlify.app/**`); otherwise Supabase falls back to the Site URL and the user lands on the public feed.

### Verification

- `src/tests/routes.test.ts`: route table, trailing slashes, invalid slugs, bad encoding.
- `src/tests/publicPostService.test.ts`: published filter, ordering, slug lookup, null on missing, mapping.
- Deploy preview: `/`, a published post, a draft slug (404), `/studio` (login), reload on a deep link.

## Accessibility and performance (later phases)

- Status changes announced through `aria-live="polite"`; confirm dialogs trap and return focus.
- Public pages: semantic `<article>`, one `<h1>`, images with width/height, below-fold `loading="lazy"`.
- Edge function responses cached 5 minutes at the CDN.

## Changelog

- 2026-11-30: Spec created; phase 1 (data model) implemented.
- 2026-12-01: Phase 1 live. Phase 2 (routes, public feed and post pages, SPA fallback, studio at `/studio`) implemented.
