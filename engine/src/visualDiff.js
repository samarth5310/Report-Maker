'use strict';

const pixelmatchMod = require('pixelmatch');
const pixelmatch = pixelmatchMod.default || pixelmatchMod;
const { PNG } = require('pngjs');

/**
 * Renders every page of a PDF Buffer into PNG Buffers using pure-WASM MuPDF.
 *
 * @param {Buffer} pdfBuffer
 * @param {{ dpi?: number }} [opts]
 * @returns {Promise<Buffer[]>}
 */
async function renderPdfToPngBuffers(pdfBuffer, opts = {}) {
  const mupdf = await import('mupdf');
  const dpi = Number(opts.dpi || 96);
  const scale = dpi / 72;
  const doc = mupdf.Document.openDocument(pdfBuffer, 'application/pdf');
  const pageCount = doc.countPages();
  const pages = [];

  for (let i = 0; i < pageCount; i++) {
    const page = doc.loadPage(i);
    const pixmap = page.toPixmap(
      mupdf.Matrix.scale(scale, scale),
      mupdf.ColorSpace.DeviceRGB,
      false,
      true
    );
    const pngBytes = Buffer.from(pixmap.asPNG());
    pixmap.destroy();
    page.destroy();
    pages.push(pngBytes);
  }

  doc.destroy();
  return pages;
}

/**
 * Compares two PNG buffers pixel-by-pixel and returns mismatch metrics plus a diff PNG buffer.
 *
 * @param {Buffer} actualBuf
 * @param {Buffer} expectedBuf
 * @param {{ pixelThreshold?: number }} [opts]
 * @returns {{ widthMatch: boolean, mismatchPixels: number, totalPixels: number, mismatchRatio: number, diffPngBuffer: Buffer | null }}
 */
function comparePngBuffers(actualBuf, expectedBuf, opts = {}) {
  const actual = PNG.sync.read(actualBuf);
  const expected = PNG.sync.read(expectedBuf);

  if (actual.width !== expected.width || actual.height !== expected.height) {
    return {
      widthMatch: false,
      mismatchPixels: Math.max(actual.width * actual.height, expected.width * expected.height),
      totalPixels: Math.max(actual.width * actual.height, expected.width * expected.height),
      mismatchRatio: 1,
      diffPngBuffer: null,
    };
  }

  const diff = new PNG({ width: actual.width, height: actual.height });
  const mismatchPixels = pixelmatch(
    actual.data,
    expected.data,
    diff.data,
    actual.width,
    actual.height,
    { threshold: opts.pixelThreshold ?? 0.12 }
  );
  const totalPixels = actual.width * actual.height;

  return {
    widthMatch: true,
    mismatchPixels,
    totalPixels,
    mismatchRatio: totalPixels > 0 ? mismatchPixels / totalPixels : 0,
    diffPngBuffer: PNG.sync.write(diff),
  };
}

module.exports = {
  renderPdfToPngBuffers,
  comparePngBuffers,
};
