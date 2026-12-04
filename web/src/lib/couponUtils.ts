import { randomBytes } from 'node:crypto';

// Unambiguous uppercase alphanumeric characters (excludes I, O, 0, 1).
const COUPON_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Generates a cryptographically random coupon code of length >= 10 characters.
 */
export function generateCouponCode(length = 12, prefix = ''): string {
  const safeLen = Math.max(10, Math.min(32, Math.floor(length)));
  const cleanPrefix = prefix
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');

  const bodyLen = Math.max(10, safeLen - cleanPrefix.length);
  const bytes = randomBytes(bodyLen);
  let body = '';
  for (let i = 0; i < bodyLen; i += 1) {
    body += COUPON_ALPHABET[bytes[i] % COUPON_ALPHABET.length];
  }
  return cleanPrefix ? `${cleanPrefix}${body}` : body;
}

/**
 * Normalizes a coupon code the same way the database RPC does.
 */
export function normalizeCouponCode(raw: string): string {
  return raw.trim().toUpperCase();
}

/**
 * Masks a coupon code for history tables (e.g., "ABCD****WXYZ").
 */
export function maskCouponCode(code: string): string {
  const normalized = normalizeCouponCode(code);
  if (normalized.length <= 6) {
    return `${normalized.slice(0, 2)}****`;
  }
  return `${normalized.slice(0, 4)}****${normalized.slice(-4)}`;
}

export interface CsvCouponRow {
  code: string;
  credits: number;
  max_redemptions: number | null;
  expires_at: string | null;
  is_active: boolean;
}

function escapeCsvCell(value: string | number | boolean | null): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  const needsFormulaGuard = /^[=+\-@]/.test(text);
  const safe = needsFormulaGuard ? `'${text}` : text;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Formats generated coupons into a CSV string safe for spreadsheet import.
 */
export function formatCouponsCsv(coupons: CsvCouponRow[]): string {
  const header = 'code,credits,max_redemptions,expires_at,is_active';
  const lines = coupons.map((c) =>
    [
      escapeCsvCell(c.code),
      escapeCsvCell(c.credits),
      escapeCsvCell(c.max_redemptions ?? 'unlimited'),
      escapeCsvCell(c.expires_at ?? ''),
      escapeCsvCell(c.is_active),
    ].join(',')
  );
  return [header, ...lines].join('\n');
}
