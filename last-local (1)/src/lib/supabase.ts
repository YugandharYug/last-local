import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const supabaseKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  import.meta.env.VITE_SUPABASE_ANON_KEY ??
  ''
).trim();

const explicitApiBase = (import.meta.env.VITE_API_URL ?? '').trim();

/**
 * Direct Supabase mode activates automatically when Supabase browser env vars
 * are present AND no separate Express backend URL (`VITE_API_URL`) is configured.
 * This lets Vercel static deployments run full multiplayer with zero 404s.
 */
export const isSupabaseMode = Boolean(supabaseUrl && supabaseKey && !explicitApiBase);

export const supabase: SupabaseClient | null = isSupabaseMode
  ? createClient(supabaseUrl, supabaseKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    })
  : null;
