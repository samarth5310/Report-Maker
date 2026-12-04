'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Resolves the report engine directory in local dev (`../../engine`) or
 * containerized layout (`/app/engine`) and loads its validated exports.
 */
function resolveEngineDir() {
  const candidates = [
    process.env.ENGINE_DIR,
    path.resolve(__dirname, '..', '..', 'engine'),
    '/app/engine',
  ].filter(Boolean);

  for (const dir of candidates) {
    const abs = path.resolve(dir);
    if (
      fs.existsSync(path.join(abs, 'src', 'validate.js')) &&
      fs.existsSync(path.join(abs, 'src', 'compilePdf.js'))
    ) {
      return abs;
    }
  }

  throw new Error(
    `Could not locate report engine directory. Checked: ${candidates.join(', ')}`
  );
}

const ENGINE_DIR = resolveEngineDir();
const { validateReport, resolveTemplateDir } = require(path.join(
  ENGINE_DIR,
  'src',
  'validate.js'
));
const { compileReportToPdf } = require(path.join(
  ENGINE_DIR,
  'src',
  'compilePdf.js'
));

module.exports = {
  ENGINE_DIR,
  validateReport,
  resolveTemplateDir,
  compileReportToPdf,
};
