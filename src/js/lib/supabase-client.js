import { createClient } from '@supabase/supabase-js';
import { config, configured } from '../config.js';
export const supabase = configured
  ? createClient(config.url, config.key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
    })
  : null;
export function requireClient() {
  if (!supabase)
    throw new Error(
      'Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local, then restart Vite. See README.md.',
    );
  return supabase;
}

export function passwordVerificationClient() {
  return createClient(config.url, config.key, {
    auth: {
      storageKey: 'centritruck-password-verification',
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
