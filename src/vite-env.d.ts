/// <reference types="vite/client" />

// Only public, browser-safe values belong here. Secrets (e.g. the Gemini key)
// live in Supabase Edge Function secrets, never in VITE_* variables.
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_ANON_KEY: string
  /** Canonical site origin for auth email redirects, e.g. https://thayer-devlog.netlify.app */
  readonly VITE_SITE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
