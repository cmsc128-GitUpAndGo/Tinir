import { getSupabase } from '@/lib/supabase/client';
import { backendError, BackendError } from './errors';

async function invoke<T>(body: object | FormData, headers?: Record<string, string>): Promise<T> {
  const { data, error } = await getSupabase().functions.invoke('media', { body, headers });
  if (error) {
    const response = (error as { context?: Response }).context;
    if (response) {
      const payload = await response.json().catch(() => null);
      if (payload?.error?.code) throw backendError({ message: JSON.stringify(payload.error) });
    }
    throw backendError(error);
  }
  return data as T;
}
export const media = {
  upload: async (listingId: string, source: Blob | { uri: string }) => {
    let file: Blob;
    if ('uri' in source) {
      const { File } = await import('expo-file-system');
      // Expo's native fetch accepts a File in FormData. It rejects React Native's URI-only parts.
      file = new File(source.uri);
    } else {
      file = source;
    }
    if (file.size > 5 * 1024 * 1024) throw new BackendError('INVALID_INPUT', 'Photos must be 5 MB or smaller.');
    const form = new FormData();
    form.append('listing_id', listingId);
    form.append('file', file);
    return invoke<{ id: string }>(form);
  },
  url: async (id: string) => {
    const result = await invoke<{ url: string; expires_in: number }>({ operation: 'read', id });
    return { ...result, url: new URL(result.url, process.env.EXPO_PUBLIC_SUPABASE_URL).toString() };
  },
  remove: (listingId: string, id: string) => invoke<{ removed: boolean }>({ operation: 'delete', listing_id: listingId, id }),
};
