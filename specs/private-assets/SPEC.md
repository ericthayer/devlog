# SPEC: Private post images

## Intent

PR #11 hid draft posts and their asset rows behind RLS, but the `assets` storage bucket stayed public. Anyone with a draft file's `/object/public/assets/<post_id>/<file>` URL could still load it. Draft media must be readable only by people who can read the draft; published media must stay viewable by signed-out visitors.

## Decision

Private bucket + signed URLs, with Storage read access tied to post visibility.

| Option | Verdict |
| --- | --- |
| **Private bucket, RLS-checked signed URLs** | **Chosen.** One rule (file readable ⇔ post readable) enforced by Postgres. Publish / unpublish needs no file moves. Rollback is one `update`. |
| Public + private bucket split, move files on publish | Rejected. Moves happen client-side after `set_post_status`, so a failure leaves files in the wrong bucket. Two sources of truth. |
| Proxy through a Netlify/Edge function | Rejected for now. Extra infra and latency for every image. |

Trade-offs accepted:

- Signed URLs change per page load, so browsers re-download images across visits (Storage CDN still caches). Revisit with an image proxy if bandwidth matters.
- Unpublishing stops new signed URLs immediately; URLs already handed out stay valid until they expire (12 h).
- Phase 4 OG/social images need a stable public URL. That will need a server-side signer or a separate public "og" path, decided in that phase.

## Database (`20261201060000_private_assets_bucket.sql`)

- `storage.buckets.public = false` for `assets`.
- `private.asset_path_post_id(text) → uuid`: first path segment as a UUID, NULL otherwise.
- Policy `assets bucket: read files of readable posts` (SELECT, `anon, authenticated`): an `exists` on `public.case_studies` that runs under the caller's RLS, so visibility follows posts exactly (published → everyone; draft / archived → author and super_admin).
- Write policies from PR #11 unchanged. Non-UUID folders stay admin-only.
- `assets.url` is unchanged: it keeps the canonical public-form URL as a stable locator.

## Client (`src/services/assetUrls.ts`)

- `signAssetUrls(urls)` → one `createSignedUrls` call per load; non-bucket URLs (blob:, third-party) pass through; unreadable files keep their stored URL.
- `toStoredAssetUrl(url)` → turns signed URLs from UI state back into the canonical locator before saving, so signed URLs are never persisted.
- `getCaseStudies` and `saveCaseStudy` return signed URLs; `App.tsx` mapping is untouched.
- Public post pages (publishing phase 2) must resolve `assets.url` with `signAssetUrls` / `withSignedAssetUrls` before rendering.

## Acceptance

- `supabase/tests/private_assets_bucket.test.sql`: anon and readers see only published files; author sees own drafts, not others'; unpublish revokes anon access; admin sees all; bucket private.
- `src/tests/assetUrls.test.ts`: URL parsing, normalisation, batch signing, failure fallback.
- After applying in prod: a draft file's public URL returns 400; published posts render images signed-out.
