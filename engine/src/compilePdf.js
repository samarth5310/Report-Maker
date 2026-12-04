'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { checkImageFile } = require('./validate');
const { renderReportTex } = require('./renderTex');

const DEFAULT_TIMEOUT_MS = 30000;

/**
 * Stages all referenced images into `<buildDir>/assets/img_NNN.<ext>` so XeLaTeX
 * never chokes on spaces, Unicode, Windows backslashes, or special characters
 * in user image filenames.
 *
 * @param {object} data
 * @param {string} baseDir
 * @param {string} buildDir
 * @returns {Map<string, string>} map from absolute source path -> relative staged path
 */
function stageAssets(data, baseDir, buildDir) {
  const assetsDir = path.join(buildDir, 'assets');
  fs.mkdirSync(assetsDir, { recursive: true });

  const imageMap = new Map();
  let counter = 1;

  const stageOne = (rawPath) => {
    const abs = path.isAbsolute(rawPath) ? rawPath : path.resolve(baseDir, rawPath);
    if (imageMap.has(abs)) return;
    const info = checkImageFile(abs);
    if (!info.ok) {
      throw new Error(info.error);
    }
    const filename = `img_${String(counter++).padStart(3, '0')}${info.ext}`;
    const destAbs = path.join(assetsDir, filename);
    fs.copyFileSync(abs, destAbs);
    imageMap.set(abs, `assets/${filename}`);
  };

  stageOne(data.meta.logos.university);
  stageOne(data.meta.logos.college);
  for (const ch of data.chapters) {
    for (const blk of ch.blocks) {
      if (blk.type === 'figure') {
        stageOne(blk.path);
      }
    }
  }

  return imageMap;
}

/**
 * Parses a XeLaTeX failure log against generated report.tex `% @FIELD:...` markers
 * to identify the exact report field and wizard step responsible.
 *
 * @param {string} texSource
 * @param {string} logText
 * @returns {{ message: string, details: Array<{ field: string, step: number, line?: number, reason: string }> }}
 */
function parseCompileError(texSource, logText) {
  const texLines = String(texSource || '').split(/\r?\n/);
  const logLines = String(logText || '').split(/\r?\n/);

  const bangIdx = logLines.findIndex((ln) => ln.startsWith('! '));
  const reason =
    bangIdx >= 0
      ? logLines[bangIdx].slice(2).trim()
      : 'XeLaTeX compilation failed';

  let texLineNum = null;
  for (let i = Math.max(0, bangIdx); i < Math.min(logLines.length, bangIdx + 15); i++) {
    const m = logLines[i].match(/^l\.(\d+)\b/);
    if (m) {
      texLineNum = Number(m[1]);
      break;
    }
  }

  let field = 'meta.title';
  let step = 8;

  if (texLineNum !== null && texLineNum >= 1) {
    const idx = Math.min(texLines.length - 1, texLineNum - 1);
    for (let j = idx; j >= 0; j--) {
      const markerMatch = texLines[j].match(/^%\s*@FIELD:([^|]+)\|STEP:(\d+)/);
      if (markerMatch) {
        field = markerMatch[1].trim();
        step = Number(markerMatch[2]);
        break;
      }
    }
  }

  return {
    message: `${reason} (near ${field})`,
    details: [
      {
        field,
        step,
        line: texLineNum ?? undefined,
        reason,
      },
    ],
  };
}

/**
 * Runs `xelatex -no-shell-escape -interaction=nonstopmode report.tex` once
 * inside `buildDir` with a strict timeout.
 *
 * @param {string} buildDir
 * @param {number} passNumber
 * @param {number} timeoutMs
 * @param {string} texSource
 * @returns {Promise<{ stdout: string, stderr: string }>}
 */
function runXelatexPass(buildDir, passNumber, timeoutMs = DEFAULT_TIMEOUT_MS, texSource = '') {
  const xelatexBin = process.env.XELATEX_BIN || 'xelatex';
  const args = ['-no-shell-escape', '-interaction=nonstopmode', 'report.tex'];

  return new Promise((resolve, reject) => {
    const proc = spawn(xelatexBin, args, {
      cwd: buildDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        proc.kill('SIGKILL');
      } catch {
        proc.kill();
      }
    }, timeoutMs);

    proc.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });

    proc.on('error', (err) => {
      clearTimeout(timer);
      if (err.code === 'ENOENT') {
        reject(
          new Error(
            `XeLaTeX compiler ('${xelatexBin}') not found in PATH. Install TeX Live / TinyTeX or run inside the provided Docker image.`
          )
        );
      } else {
        reject(new Error(`Failed to spawn xelatex (pass ${passNumber}): ${err.message}`));
      }
    });

    proc.on('close', (code, signal) => {
      clearTimeout(timer);
      if (timedOut) {
        const timeoutErr = new Error(`XeLaTeX pass ${passNumber} timed out after ${timeoutMs}ms`);
        timeoutErr.code = 'COMPILE_TIMEOUT';
        reject(timeoutErr);
        return;
      }
      if (code !== 0) {
        const logPath = path.join(buildDir, 'report.log');
        const fullLog = fs.existsSync(logPath)
          ? fs.readFileSync(logPath, 'utf8')
          : stdout;
        const parsed = parseCompileError(texSource, fullLog);
        const logTail = fullLog.split(/\r?\n/).slice(-40).join('\n');
        const err = new Error(
          `XeLaTeX pass ${passNumber} failed (exit code ${code ?? signal}): ${parsed.message}\n${logTail}`
        );
        err.code = 'COMPILE_ERROR';
        err.details = parsed.details;
        reject(err);
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

/**
 * Full pipeline: stage assets + theme, render report.tex via Nunjucks,
 * run XeLaTeX twice (for TOC, LOF, and cross-references), and write output PDF.
 *
 * @param {object} data Validated report object
 * @param {string} templateDir
 * @param {string} outPdfPath
 * @param {{ baseDir?: string, timeoutMs?: number, keepTempDir?: string, watermark?: boolean | string }} [options]
 * @returns {Promise<{ outPdfPath: string, texPath?: string, passes: number }>}
 */
async function compileReportToPdf(data, templateDir, outPdfPath, options = {}) {
  const baseDir = options.baseDir ? path.resolve(options.baseDir) : process.cwd();
  const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
  const resolvedOutPdf = path.resolve(outPdfPath);

  const buildDir = options.keepTempDir
    ? path.resolve(options.keepTempDir)
    : fs.mkdtempSync(path.join(os.tmpdir(), 'vtu-report-'));

  fs.mkdirSync(buildDir, { recursive: true });

  for (const stale of ['report.aux', 'report.toc', 'report.lof', 'report.out', 'report.pdf']) {
    const stalePath = path.join(buildDir, stale);
    if (fs.existsSync(stalePath)) {
      fs.rmSync(stalePath, { force: true });
    }
  }

  try {
    const stagedThemePath = path.join(buildDir, 'theme.tex');
    fs.copyFileSync(path.join(templateDir, 'theme.tex'), stagedThemePath);

    const imageMap = stageAssets(data, baseDir, buildDir);
    const texSource = renderReportTex(data, templateDir, {
      baseDir,
      imageMap,
      themePath: 'theme.tex',
      watermark: options.watermark,
    });

    const texPath = path.join(buildDir, 'report.tex');
    fs.writeFileSync(texPath, texSource, 'utf8');

    await runXelatexPass(buildDir, 1, timeoutMs, texSource);
    await runXelatexPass(buildDir, 2, timeoutMs, texSource);

    const builtPdf = path.join(buildDir, 'report.pdf');
    if (!fs.existsSync(builtPdf)) {
      throw new Error('XeLaTeX finished without producing report.pdf');
    }

    fs.mkdirSync(path.dirname(resolvedOutPdf), { recursive: true });
    fs.copyFileSync(builtPdf, resolvedOutPdf);

    return {
      outPdfPath: resolvedOutPdf,
      texPath: options.keepTempDir ? texPath : undefined,
      passes: 2,
    };
  } finally {
    if (!options.keepTempDir) {
      fs.rmSync(buildDir, { recursive: true, force: true });
    }
  }
}

module.exports = {
  compileReportToPdf,
  runXelatexPass,
  stageAssets,
  parseCompileError,
  DEFAULT_TIMEOUT_MS,
};
