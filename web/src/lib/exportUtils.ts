import crypto from 'crypto';

/**
 * Produces deterministic JSON string with sorted object keys regardless of property insertion order.
 */
export function canonicalJsonStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJsonStringify(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonicalJsonStringify(obj[k])}`)
    .join(',')}}`;
}

/**
 * Computes a deterministic SHA-256 revision hash from:
 * - canonical reportJson
 * - ordered asset hash map (`assetRef -> sha256`)
 * - templateId
 */
export function computeReportRevisionHash(input: {
  reportJson: Record<string, unknown>;
  imageHashes: Record<string, string>;
  templateId: string;
}): string {
  const payload = canonicalJsonStringify({
    templateId: input.templateId || 'bgmit-mini-project-v1',
    reportJson: input.reportJson,
    imageHashes: input.imageHashes,
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

/**
 * Sanitizes ShortTitle into `<ShortTitle>_Report_<YYYY-MM-DD>.pdf`, stripping path
 * separators, quotes, control characters, and unsafe filesystem symbols.
 */
export function sanitizeExportFilename(
  shortTitle: string,
  date: Date = new Date(),
  extension: 'pdf' | 'docx' = 'pdf'
): string {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const stamp = `${yyyy}-${mm}-${dd}`;

  const cleanedTitle = String(shortTitle || '')
    .replace(/[\x00-\x1f/\\<>:"|?*]/g, ' ')
    .replace(/[^A-Za-z0-9-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);

  const prefix = cleanedTitle || 'VTU';
  return `${prefix}_Report_${stamp}.${extension}`;
}

export function sanitizeWordExportFilename(shortTitle: string, date: Date = new Date()): string {
  return sanitizeExportFilename(shortTitle, date, 'docx');
}
