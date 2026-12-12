'use client';

import { isFirebaseConfigured } from './firebase';
import { isSupabaseConfigured } from './supabaseClient';
import { firebaseBackend } from './firebaseBackend';
import { supabaseBackend } from './supabaseBackend';
import { demoBackend } from './demo';

/**
 * Backend selection, in order of preference:
 *   1. Firebase  — if its six env vars are present
 *   2. Supabase  — if its URL + publishable key are present
 *   3. Demo      — local multi-tab mode, no setup at all
 *
 * The three implementations expose the same interface, so the UI never changes.
 */
export function getBackend() {
  if (isFirebaseConfigured) return firebaseBackend;
  if (isSupabaseConfigured) return supabaseBackend;
  return demoBackend;
}

export function activeMode() {
  if (isFirebaseConfigured) return 'firebase';
  if (isSupabaseConfigured) return 'supabase';
  return 'demo';
}

export { isFirebaseConfigured, isSupabaseConfigured };
