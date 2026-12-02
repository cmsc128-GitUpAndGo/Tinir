export function supabaseServiceUrl(value: string, development: boolean): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Supabase must be configured with a valid service URL.');
  }

  if (url.protocol !== 'https:' && !(development && url.protocol === 'http:')) {
    throw new Error(development ? 'Supabase connections require HTTP or HTTPS.' : 'Production Supabase connections require HTTPS.');
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('The Supabase service URL cannot contain credentials, a query, or a fragment.');
  }

  return url;
}
