import 'react-native-url-polyfill/auto';
import { createClient, processLock, type SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import type { Database } from './database.types';
import { supabaseServiceUrl } from './service-url';
import { sessionStorage } from './storage';

let client: SupabaseClient<Database> | undefined;
export function getSupabase(): SupabaseClient<Database> {
  if (client) return client;
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('Supabase is not configured. Run npm run backend:env and restart Expo.');
  const endpoint = supabaseServiceUrl(url, __DEV__);
  client = createClient<Database>(endpoint.href, key, {
    auth: {
      storage: sessionStorage, storageKey: `tinir-${endpoint.host.replace(/[^a-zA-Z0-9_-]/g, '_')}-auth`, persistSession: Platform.OS !== 'web' || typeof window !== 'undefined',
      autoRefreshToken: true, detectSessionInUrl: false, flowType: 'pkce', lock: processLock,
    },
  });
  return client;
}
export function isBackendConfigured(): boolean {
  return Boolean(process.env.EXPO_PUBLIC_SUPABASE_URL && process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}
