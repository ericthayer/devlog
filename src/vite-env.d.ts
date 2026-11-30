/// <reference types="vite/client" />

// Only public, browser-safe values belong here. Secrets (e.g. the Gemini key)
// live in Supabase Edge Function secrets, never in VITE_* variables.
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_ANON_KEY: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
