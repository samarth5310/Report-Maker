function cleanEnvValue(raw: string | undefined): string {
  if (!raw) return '';
  let val = raw.trim();
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    val = val.slice(1, -1).trim();
  }
  return val.replace(/[\r\n]+/g, '').trim();
}

/**
 * Sanitizes and validates Supabase URL and API key environment variables so
 * accidental quotes, line breaks, or trailing whitespace from deployment dashboards
 * don't cause cryptic `Failed to execute 'fetch' on 'Window': Invalid value` errors.
 */
export function resolveSupabaseEnv(
  urlRaw: string | undefined,
  keyRaw: string | undefined,
  keyName: 'NEXT_PUBLIC_SUPABASE_ANON_KEY' | 'SUPABASE_SERVICE_ROLE_KEY' = 'NEXT_PUBLIC_SUPABASE_ANON_KEY'
): { url: string; key: string } {
  const url = cleanEnvValue(urlRaw);
  const key = cleanEnvValue(keyRaw);

  if (!url || !key) {
    throw new Error(
      `Missing NEXT_PUBLIC_SUPABASE_URL or ${keyName} environment variables.`
    );
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error(
      `Invalid NEXT_PUBLIC_SUPABASE_URL ("${url.slice(0, 40)}"). Check your deployment environment variables for typos, quotes, or missing https://.`
    );
  }

  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    throw new Error(
      'Invalid NEXT_PUBLIC_SUPABASE_URL: URL must start with https:// or http://.'
    );
  }

  // HTTP header values in browser fetch() must be printable ASCII without spaces/control/non-Latin1 chars.
  if (!/^[\x21-\x7E]+$/.test(key)) {
    throw new Error(
      `Invalid ${keyName}: contains spaces, line breaks, or unsupported characters. Re-copy the exact key from Supabase Project Settings -> API and redeploy.`
    );
  }

  return {
    url: parsedUrl.origin + parsedUrl.pathname.replace(/\/+$/, ''),
    key,
  };
}
