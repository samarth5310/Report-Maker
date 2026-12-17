import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveSupabaseEnv } from '../src/lib/supabase/env';

test('resolveSupabaseEnv cleans whitespace, newlines, quotes, and trailing slashes', () => {
  const result = resolveSupabaseEnv(
    ' "https://abcxyz.supabase.co/" \r\n',
    " 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test.sig\r\n' "
  );
  assert.equal(result.url, 'https://abcxyz.supabase.co');
  assert.equal(result.key, 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test.sig');
});

test('resolveSupabaseEnv rejects invalid URL and non-ASCII/space API keys cleanly', () => {
  assert.throws(
    () => resolveSupabaseEnv('abcxyz.supabase.co', 'valid-ascii-key'),
    /Invalid NEXT_PUBLIC_SUPABASE_URL/
  );
  assert.throws(
    () => resolveSupabaseEnv('https://abcxyz.supabase.co', 'eyJ…bad-key'),
    /Invalid NEXT_PUBLIC_SUPABASE_ANON_KEY/
  );
  assert.throws(
    () => resolveSupabaseEnv('https://abcxyz.supabase.co', 'key with space'),
    /Invalid NEXT_PUBLIC_SUPABASE_ANON_KEY/
  );
});
