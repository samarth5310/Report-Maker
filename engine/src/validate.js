'use strict';

const fs = require('fs');
const path = require('path');
const Ajv = require('ajv');
const addFormats = require('ajv-formats');

const SCHEMA_PATH = path.resolve(__dirname, '..', 'report.schema.json');
const TEMPLATES_DIR = path.resolve(__dirname, '..', 'templates');
const DEFAULT_TEMPLATE_ID = 'bgmit-mini-project-v1';
const TEMPLATE_ALIASES = {
  'bgmit-vtu': DEFAULT_TEMPLATE_ID,
};

let cachedValidator = null;

function getValidator() {
  if (cachedValidator) {
    return cachedValidator;
  }
  const schema = JSON.parse(fs.readFileSync(SCHEMA_PATH, 'utf8'));
  const ajv = new Ajv({
    allErrors: true,
    allowUnionTypes: true,
  });
  addFormats(ajv);
  cachedValidator = ajv.compile(schema);
  return cachedValidator;
}

/**
 * Checks whether a file exists and begins with valid PNG or JPEG magic bytes.
 *
 * @param {string} absPath
 * @returns {{ ok: boolean, error?: string, ext?: string }}
 */
function checkImageFile(absPath) {
  if (!fs.existsSync(absPath)) {
    return { ok: false, error: `Image file not found: ${absPath}` };
  }
  const stat = fs.statSync(absPath);
  if (!stat.isFile()) {
    return { ok: false, error: `Image path is not a file: ${absPath}` };
  }
  if (stat.size < 8) {
    return { ok: false, error: `Image file is empty or corrupt: ${absPath}` };
  }

  const fd = fs.openSync(absPath, 'r');
  try {
    const buf = Buffer.alloc(8);
    fs.readSync(fd, buf, 0, 8, 0);
    const isPng =
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a;
    const isJpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    if (!isPng && !isJpg) {
      return {
        ok: false,
        error: `Unsupported image format (expected PNG or JPEG header): ${absPath}`,
      };
    }
    return { ok: true, ext: isPng ? '.png' : '.jpg' };
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Formats Ajv errors into concise, actionable messages, filtering noisy
 * oneOf branch failures when a block's `type` identifies the intended branch.
 *
 * @param {import('ajv').ErrorObject[]} errors
 * @param {object} data
 * @returns {string[]}
 */
function formatAjvErrors(errors, data) {
  const messages = [];
  const seen = new Set();

  for (const err of errors) {
    const instancePath = err.instancePath || '(root)';
    // Filter out irrelevant oneOf branch errors for discriminated chapter blocks
    const blockMatch = instancePath.match(/^\/chapters\/(\d+)\/blocks\/(\d+)/);
    if (blockMatch && err.schemaPath.startsWith('#/definitions/block/oneOf/')) {
      const chIdx = Number(blockMatch[1]);
      const blIdx = Number(blockMatch[2]);
      const block = data?.chapters?.[chIdx]?.blocks?.[blIdx];
      const branchIdx = Number(err.schemaPath.split('/')[4]);
      const branchTypes = ['heading', 'paragraph', 'list', 'table', 'figure', 'summary'];
      if (block && typeof block.type === 'string' && branchTypes.includes(block.type)) {
        if (branchTypes[branchIdx] !== block.type) {
          continue;
        }
      }
      if (err.keyword === 'oneOf' && block && branchTypes.includes(block.type)) {
        continue;
      }
    }

    let msg;
    if (err.keyword === 'required') {
      msg = `${instancePath}: missing required property '${err.params.missingProperty}'`;
    } else if (err.keyword === 'additionalProperties') {
      msg = `${instancePath}: unknown property '${err.params.additionalProperty}'`;
    } else if (err.keyword === 'enum') {
      msg = `${instancePath}: ${err.message} (${err.params.allowedValues.join(', ')})`;
    } else {
      msg = `${instancePath}: ${err.message}`;
    }

    if (!seen.has(msg)) {
      seen.add(msg);
      messages.push(msg);
    }
  }

  return messages;
}

/**
 * Resolves a template directory safely (rejecting path traversal).
 *
 * @param {string} templateId
 * @returns {string}
 */
function resolveTemplateDir(templateId) {
  const rawId = templateId || DEFAULT_TEMPLATE_ID;
  const id = TEMPLATE_ALIASES[rawId] || rawId;
  if (!/^[a-z0-9-]+$/.test(id)) {
    throw new Error(
      `Invalid template ID '${id}'. Only lowercase letters, digits, and hyphens are allowed.`
    );
  }
  const resolved = path.resolve(TEMPLATES_DIR, id);
  const rel = path.relative(TEMPLATES_DIR, resolved);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Invalid template path traversal attempt: ${id}`);
  }
  const njkPath = path.join(resolved, 'report.tex.njk');
  const themePath = path.join(resolved, 'theme.tex');
  if (!fs.existsSync(njkPath) || !fs.existsSync(themePath)) {
    throw new Error(
      `Template '${id}' not found or incomplete (expected report.tex.njk and theme.tex in ${resolved}).`
    );
  }
  return resolved;
}

/**
 * Lists all valid templates installed under `templates/<id>/`.
 *
 * @returns {Array<{ id: string, name: string, description: string, defaultReportType: string }>}
 */
function listTemplates() {
  if (!fs.existsSync(TEMPLATES_DIR)) return [];
  const entries = fs.readdirSync(TEMPLATES_DIR, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(TEMPLATES_DIR, entry.name);
    if (
      !fs.existsSync(path.join(dir, 'report.tex.njk')) ||
      !fs.existsSync(path.join(dir, 'theme.tex'))
    ) {
      continue;
    }
    let meta = {
      id: entry.name,
      name: entry.name,
      description: '',
      defaultReportType: 'Project Report',
    };
    const manifestPath = path.join(dir, 'manifest.json');
    if (fs.existsSync(manifestPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        meta = { ...meta, ...parsed, id: entry.name };
      } catch {
        // Ignore malformed manifest and fall back to folder name
      }
    }
    results.push(meta);
  }
  return results.sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * Validates parsed report JSON against report.schema.json plus semantic rules
 * (table column counts, non-empty trimmed strings, template existence, and
 * optional on-disk image verification).
 *
 * @param {unknown} rawData
 * @param {{ baseDir?: string, checkFiles?: boolean, templateOverride?: string }} [options]
 * @returns {{ valid: boolean, data?: object, errors: string[], templateDir?: string }}
 */
function validateReport(rawData, options = {}) {
  const baseDir = options.baseDir ? path.resolve(options.baseDir) : process.cwd();
  const checkFiles = options.checkFiles !== false;

  if (!rawData || typeof rawData !== 'object' || Array.isArray(rawData)) {
    return {
      valid: false,
      errors: ['(root): report JSON must be a non-null JSON object'],
    };
  }

  // Clone deeply so Ajv defaults don't mutate caller's input unexpectedly
  const data = JSON.parse(JSON.stringify(rawData));
  const validate = getValidator();
  const schemaValid = validate(data);

  const errors = schemaValid ? [] : formatAjvErrors(validate.errors || [], data);

  // Semantic checks on whitespace-only strings and tables
  if (typeof data.meta?.title === 'string' && data.meta.title.trim().length === 0) {
    errors.push('/meta/title: must not be blank');
  }
  if (typeof data.meta?.short_title === 'string' && data.meta.short_title.trim().length === 0) {
    errors.push('/meta/short_title: must not be blank');
  }

  if (Array.isArray(data.chapters)) {
    data.chapters.forEach((ch, ci) => {
      if (typeof ch.title === 'string' && ch.title.trim().length === 0) {
        errors.push(`/chapters/${ci}/title: must not be blank`);
      }
      if (!Array.isArray(ch.blocks)) return;
      ch.blocks.forEach((blk, bi) => {
        if (blk && blk.type === 'table') {
          const colCount = Array.isArray(blk.headers) ? blk.headers.length : 0;
          if (Array.isArray(blk.rows)) {
            blk.rows.forEach((row, ri) => {
              if (Array.isArray(row) && row.length !== colCount) {
                errors.push(
                  `/chapters/${ci}/blocks/${bi}/rows/${ri}: expected ${colCount} cells to match headers, got ${row.length}`
                );
              }
            });
          }
          if (Array.isArray(blk.col_widths) && blk.col_widths.length !== colCount) {
            errors.push(
              `/chapters/${ci}/blocks/${bi}/col_widths: expected ${colCount} widths to match headers, got ${blk.col_widths.length}`
            );
          }
        }
      });
    });
  }

  const templateId = options.templateOverride || data.meta?.template || DEFAULT_TEMPLATE_ID;
  let templateDir;
  try {
    templateDir = resolveTemplateDir(templateId);
  } catch (err) {
    errors.push(`/meta/template: ${err.message}`);
  }

  if (checkFiles && errors.length === 0) {
    const resolveImg = (p) => (path.isAbsolute(p) ? p : path.resolve(baseDir, p));
    if (data.meta?.logos?.university) {
      const res = checkImageFile(resolveImg(data.meta.logos.university));
      if (!res.ok) errors.push(`/meta/logos/university: ${res.error}`);
    }
    if (data.meta?.logos?.college) {
      const res = checkImageFile(resolveImg(data.meta.logos.college));
      if (!res.ok) errors.push(`/meta/logos/college: ${res.error}`);
    }
    if (Array.isArray(data.chapters)) {
      data.chapters.forEach((ch, ci) => {
        if (!Array.isArray(ch.blocks)) return;
        ch.blocks.forEach((blk, bi) => {
          if (blk?.type === 'figure' && blk.path) {
            const res = checkImageFile(resolveImg(blk.path));
            if (!res.ok) errors.push(`/chapters/${ci}/blocks/${bi}/path: ${res.error}`);
          }
        });
      });
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return { valid: true, data, errors: [], templateDir };
}

module.exports = {
  validateReport,
  resolveTemplateDir,
  listTemplates,
  checkImageFile,
  DEFAULT_TEMPLATE_ID,
  TEMPLATE_ALIASES,
  SCHEMA_PATH,
  TEMPLATES_DIR,
};
