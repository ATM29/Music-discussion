'use client';

import { createClient } from '@supabase/supabase-js';

/**
 * Supabase client. Only the publishable/anon key is used, which is safe to ship
 * in the browser; access is fenced by the jam_* row-level-security policies and
 * the jam-audio bucket policy.
 */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

let _client = null;

export function sb() {
  if (!isSupabaseConfigured) throw new Error('Supabase is not configured');
  if (!_client) {
    _client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false },
      realtime: { params: { eventsPerSecond: 20 } },
    });
  }
  return _client;
}
