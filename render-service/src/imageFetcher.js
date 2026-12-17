'use strict';

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const MAX_IMAGE_BYTES = Number(process.env.MAX_IMAGE_BYTES || 5 * 1024 * 1024); // 5 MB
const MAX_DIMENSION_PX = Number(process.env.MAX_IMAGE_DIMENSION_PX || 6000);
const MAX_TOTAL_PIXELS = Number(process.env.MAX_IMAGE_PIXELS || 25_000_000);
const FETCH_TIMEOUT_MS = 15000;

class ImageFetchError extends Error {
  /**
   * @param {string} message
   * @param {Array<{ field: string, step: number, reason: string }>} details
   */
  constructor(message, details = []) {
    super(message);
    this.name = 'ImageFetchError';
    this.code = 'IMAGE_ERROR';
    this.statusCode = 400;
    this.details = details;
  }
}

/**
 * Sniffs PNG or JPEG magic bytes from an in-memory Buffer.
 *
 * @param {Buffer} buf
 * @returns {{ ok: boolean, ext?: '.png' | '.jpg', mime?: string, reason?: string }}
 */
function sniffImageBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 8) {
    return { ok: false, reason: 'Image payload is empty or corrupt.' };
  }

  const isPng =
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a;

  if (isPng) {
    return { ok: true, ext: '.png', mime: 'image/png' };
  }

  const isJpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (isJpg) {
    return { ok: true, ext: '.jpg', mime: 'image/jpeg' };
  }

  return {
    ok: false,
    reason: 'Unsupported file content: only PNG and JPEG images (verified via file header) are accepted.',
  };
}

/**
 * Validates pixel bounds via Sharp and re-encodes the image cleanly into a fresh
 * PNG or JPEG buffer so all EXIF, GPS, XMP, ICC, and appended payloads are stripped.
 *
 * @param {Buffer} rawBuffer
 * @param {string} field
 * @param {number} step
 * @returns {Promise<{ buffer: Buffer, ext: '.png' | '.jpg', width: number, height: number }>}
 */
async function sanitizeAndReencodeImage(rawBuffer, field, step) {
  if (!Buffer.isBuffer(rawBuffer) || rawBuffer.length > MAX_IMAGE_BYTES) {
    throw new ImageFetchError(`Image exceeds maximum size (${MAX_IMAGE_BYTES} bytes).`, [
      { field, step, reason: 'Image exceeds maximum 5 MB file size limit.' },
    ]);
  }

  const sniff = sniffImageBuffer(rawBuffer);
  if (!sniff.ok) {
    throw new ImageFetchError(sniff.reason, [{ field, step, reason: sniff.reason }]);
  }

  let metadata;
  try {
    metadata = await sharp(rawBuffer, {
      limitInputPixels: MAX_TOTAL_PIXELS,
      failOn: 'truncated',
    }).metadata();
  } catch (err) {
    throw new ImageFetchError(`Corrupt or oversized image (${err.message})`, [
      {
        field,
        step,
        reason: `Image could not be decoded safely or exceeds ${MAX_TOTAL_PIXELS} pixel limit.`,
      },
    ]);
  }

  if (!metadata.width || !metadata.height) {
    throw new ImageFetchError('Image dimensions missing.', [
      { field, step, reason: 'Could not read image dimensions.' },
    ]);
  }

  if (metadata.width > MAX_DIMENSION_PX || metadata.height > MAX_DIMENSION_PX) {
    throw new ImageFetchError(
      `Image dimensions ${metadata.width}x${metadata.height} exceed ${MAX_DIMENSION_PX}px limit.`,
      [
        {
          field,
          step,
          reason: `Image dimensions (${metadata.width}x${metadata.height}) exceed max ${MAX_DIMENSION_PX}x${MAX_DIMENSION_PX}px.`,
        },
      ]
    );
  }

  if (metadata.format !== 'png' && metadata.format !== 'jpeg') {
    throw new ImageFetchError(`Unsupported decoded image format: ${metadata.format}`, [
      { field, step, reason: 'Decoded format must be PNG or JPEG.' },
    ]);
  }

  try {
    const pipeline = sharp(rawBuffer, { limitInputPixels: MAX_TOTAL_PIXELS }).rotate();
    const outBuffer =
      metadata.format === 'png'
        ? await pipeline.png({ compressionLevel: 9 }).toBuffer()
        : await pipeline.jpeg({ quality: 92, mozjpeg: true }).toBuffer();

    return {
      buffer: outBuffer,
      ext: metadata.format === 'png' ? '.png' : '.jpg',
      width: metadata.width,
      height: metadata.height,
    };
  } catch (err) {
    throw new ImageFetchError(`Failed to strip metadata and re-encode image: ${err.message}`, [
      { field, step, reason: 'Image re-encoding failed.' },
    ]);
  }
}

/**
 * Reads a streamed fetch response up to MAX_IMAGE_BYTES without unbounded buffering.
 */
async function readBoundedResponseBuffer(response) {
  const contentLength = response.headers.get('content-length');
  if (contentLength && Number(contentLength) > MAX_IMAGE_BYTES) {
    throw new Error(`Image exceeds maximum allowed size of ${MAX_IMAGE_BYTES} bytes (5 MB).`);
  }

  if (!response.body) {
    const ab = await response.arrayBuffer();
    const buf = Buffer.from(ab);
    if (buf.length > MAX_IMAGE_BYTES) {
      throw new Error(`Image exceeds maximum allowed size of ${MAX_IMAGE_BYTES} bytes (5 MB).`);
    }
    return buf;
  }

  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > MAX_IMAGE_BYTES) {
        await reader.cancel().catch(() => {});
        throw new Error(`Image exceeds maximum allowed size of ${MAX_IMAGE_BYTES} bytes (5 MB).`);
      }
      chunks.push(Buffer.from(value));
    }
  }

  return Buffer.concat(chunks, total);
}

/**
 * Resolves and stages all logos and figure images from:
 * - `bundled://...` local engine fixtures
 * - `inlineImages` base64 map (for network-isolated render containers)
 * - `imageUrls` signed HTTP/HTTPS URL map
 * Validates magic bytes, enforces pixel bounds, re-encodes via Sharp to strip metadata,
 * and writes clean staged images to `<stagingDir>/staged/`.
 *
 * @param {object} reportJson
 * @param {{ imageUrls?: Record<string, string>, inlineImages?: Record<string, string> }} sources
 * @param {string} stagingDir
 * @param {string} engineDir
 * @returns {Promise<object>}
 */
async function stageReportImages(reportJson, sources = {}, stagingDir, engineDir) {
  if (!reportJson || typeof reportJson !== 'object' || Array.isArray(reportJson)) {
    throw new ImageFetchError('reportJson must be an object', [
      { field: 'meta.title', step: 1, reason: 'reportJson must be an object' },
    ]);
  }

  // Support legacy call signature stageReportImages(reportJson, imageUrls, stagingDir, engineDir)
  const imageUrls =
    sources && ('imageUrls' in sources || 'inlineImages' in sources)
      ? sources.imageUrls || {}
      : sources || {};
  const inlineImages =
    sources && ('inlineImages' in sources ? sources.inlineImages || {} : {});

  const cloned = JSON.parse(JSON.stringify(reportJson));
  const stagedDir = path.join(stagingDir, 'staged');
  fs.mkdirSync(stagedDir, { recursive: true });

  const bundledSampleDir = path.resolve(engineDir, 'assets', 'sample');
  const cache = new Map();
  let counter = 1;

  const resolveSingleAsset = async (rawRef, field, step) => {
    if (!rawRef || typeof rawRef !== 'string') {
      throw new ImageFetchError(`Missing image reference for ${field}`, [
        { field, step, reason: 'Image is required.' },
      ]);
    }

    if (cache.has(rawRef)) {
      return cache.get(rawRef);
    }

    let rawBuffer;
    if (rawRef.startsWith('bundled://')) {
      const rawFilename = rawRef.slice('bundled://'.length);
      if (!/^[a-zA-Z0-9._-]+$/.test(rawFilename)) {
        throw new ImageFetchError(`Invalid bundled image name: ${rawFilename}`, [
          { field, step, reason: 'Invalid bundled asset filename.' },
        ]);
      }
      const candidates =
        rawFilename === 'bgmit-logo.jpg'
          ? ['bgmit-logo.jpg', 'bgmit-logo.png']
          : [rawFilename];
      let resolvedPath = null;
      for (const candidateName of candidates) {
        const absBundled = path.resolve(bundledSampleDir, candidateName);
        const relCheck = path.relative(bundledSampleDir, absBundled);
        if (!relCheck.startsWith('..') && !path.isAbsolute(relCheck) && fs.existsSync(absBundled)) {
          resolvedPath = absBundled;
          break;
        }
      }
      if (!resolvedPath) {
        throw new ImageFetchError(`Bundled image not found: ${rawFilename}`, [
          { field, step, reason: `Bundled asset '${rawFilename}' was not found.` },
        ]);
      }
      rawBuffer = fs.readFileSync(resolvedPath);
    } else if (inlineImages && typeof inlineImages[rawRef] === 'string') {
      const b64 = inlineImages[rawRef].replace(/^data:image\/[a-z]+;base64,/i, '');
      rawBuffer = Buffer.from(b64, 'base64');
    } else {
      const signedUrl = imageUrls && typeof imageUrls === 'object' ? imageUrls[rawRef] : undefined;
      if (!signedUrl || typeof signedUrl !== 'string') {
        throw new ImageFetchError(`Missing image payload or signed URL for '${rawRef}'`, [
          { field, step, reason: 'Uploaded image URL is missing. Please re-upload the image.' },
        ]);
      }

      let parsedUrl;
      try {
        parsedUrl = new URL(signedUrl);
      } catch {
        throw new ImageFetchError(`Invalid URL for '${rawRef}'`, [
          { field, step, reason: 'Image URL is malformed.' },
        ]);
      }

      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        throw new ImageFetchError(`Unsupported URL protocol for '${rawRef}'`, [
          { field, step, reason: 'Only HTTP/HTTPS image URLs are allowed.' },
        ]);
      }

      let resp;
      try {
        resp = await fetch(parsedUrl.toString(), {
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
      } catch (err) {
        throw new ImageFetchError(`Failed to download image (${err.message})`, [
          { field, step, reason: `Could not fetch uploaded image: ${err.message}` },
        ]);
      }

      if (!resp.ok) {
        throw new ImageFetchError(`Image fetch returned HTTP ${resp.status}`, [
          { field, step, reason: `Image storage returned HTTP ${resp.status}. Please re-upload.` },
        ]);
      }

      try {
        rawBuffer = await readBoundedResponseBuffer(resp);
      } catch (err) {
        throw new ImageFetchError(err.message, [{ field, step, reason: err.message }]);
      }
    }

    const sanitized = await sanitizeAndReencodeImage(rawBuffer, field, step);
    const stagedRel = `staged/img_${String(counter++).padStart(3, '0')}${sanitized.ext}`;
    fs.writeFileSync(path.join(stagingDir, stagedRel), sanitized.buffer);
    cache.set(rawRef, stagedRel);
    return stagedRel;
  };

  if (cloned.meta?.logos?.university) {
    cloned.meta.logos.university = await resolveSingleAsset(
      cloned.meta.logos.university,
      'meta.logos.university',
      3
    );
  }
  if (cloned.meta?.logos?.college) {
    cloned.meta.logos.college = await resolveSingleAsset(
      cloned.meta.logos.college,
      'meta.logos.college',
      3
    );
  }

  if (Array.isArray(cloned.chapters)) {
    for (let ci = 0; ci < cloned.chapters.length; ci++) {
      const ch = cloned.chapters[ci];
      if (!ch || !Array.isArray(ch.blocks)) continue;
      for (let bi = 0; bi < ch.blocks.length; bi++) {
        const blk = ch.blocks[bi];
        if (blk && blk.type === 'figure' && blk.path) {
          blk.path = await resolveSingleAsset(
            blk.path,
            `chapters[${ci}].blocks[${bi}].path`,
            6
          );
        }
      }
    }
  }

  return cloned;
}

module.exports = {
  MAX_IMAGE_BYTES,
  MAX_DIMENSION_PX,
  MAX_TOTAL_PIXELS,
  ImageFetchError,
  sniffImageBuffer,
  sanitizeAndReencodeImage,
  stageReportImages,
};
