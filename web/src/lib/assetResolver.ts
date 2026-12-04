export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export type DetectedImageMime = 'image/png' | 'image/jpeg';

/**
 * Checks PNG or JPEG file signature magic bytes server-side.
 */
export function sniffImageMagicBytes(buffer: Uint8Array): DetectedImageMime | null {
  if (!buffer || buffer.length < 8) return null;

  const isPng =
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;
  if (isPng) return 'image/png';

  const isJpg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (isJpg) return 'image/jpeg';

  return null;
}

/**
 * Extracts all `asset://...` storage object paths referenced in built reportJson.
 */
export function collectAssetKeys(reportJson: Record<string, unknown>): string[] {
  const keys = new Set<string>();
  const meta = reportJson.meta as { logos?: { university?: string; college?: string } } | undefined;

  if (typeof meta?.logos?.university === 'string' && meta.logos.university.startsWith('asset://')) {
    keys.add(meta.logos.university);
  }
  if (typeof meta?.logos?.college === 'string' && meta.logos.college.startsWith('asset://')) {
    keys.add(meta.logos.college);
  }

  const chapters = Array.isArray(reportJson.chapters) ? reportJson.chapters : [];
  for (const ch of chapters) {
    const blocks = Array.isArray((ch as { blocks?: unknown[] })?.blocks)
      ? ((ch as { blocks: unknown[] }).blocks)
      : [];
    for (const blk of blocks) {
      const figPath = (blk as { type?: string; path?: string })?.path;
      if (
        (blk as { type?: string })?.type === 'figure' &&
        typeof figPath === 'string' &&
        figPath.startsWith('asset://')
      ) {
        keys.add(figPath);
      }
    }
  }

  return Array.from(keys);
}
