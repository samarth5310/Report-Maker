'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { validateReport, listTemplates } = require('../src/validate');
const { compileReportToPdf } = require('../src/compilePdf');
const { renderPdfToPngBuffers } = require('../src/visualDiff');

const ENGINE_DIR = path.resolve(__dirname, '..');
const BASELINES_DIR = path.join(ENGINE_DIR, 'test', 'baselines');

async function generateBaselinesForTemplate(tplId) {
  const tplDir = path.join(ENGINE_DIR, 'templates', tplId);
  const samplePath = path.join(tplDir, 'sample.json');
  if (!fs.existsSync(samplePath)) {
    throw new Error(`Missing sample.json for template '${tplId}' at ${samplePath}`);
  }

  const raw = JSON.parse(fs.readFileSync(samplePath, 'utf8'));
  const validation = validateReport(raw, {
    baseDir: ENGINE_DIR,
    checkFiles: true,
    templateOverride: tplId,
  });
  if (!validation.valid) {
    throw new Error(`Invalid sample.json for '${tplId}': ${validation.errors.join('; ')}`);
  }

  const tmpPdf = path.join(os.tmpdir(), `baseline-${tplId}-${Date.now()}.pdf`);
  try {
    await compileReportToPdf(validation.data, validation.templateDir, tmpPdf, {
      baseDir: ENGINE_DIR,
    });
    const pdfBuf = fs.readFileSync(tmpPdf);
    const pngPages = await renderPdfToPngBuffers(pdfBuf, { dpi: 96 });

    const outDir = path.join(BASELINES_DIR, tplId);
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });

    pngPages.forEach((buf, idx) => {
      const pageName = `page-${String(idx + 1).padStart(3, '0')}.png`;
      fs.writeFileSync(path.join(outDir, pageName), buf);
    });

    console.log(`[visual-baselines] Updated ${pngPages.length} reference PNG pages for '${tplId}'`);
  } finally {
    fs.rmSync(tmpPdf, { force: true });
  }
}

async function main() {
  const onlyId = process.argv[2];
  const templates = listTemplates();
  const targets = onlyId ? templates.filter((t) => t.id === onlyId) : templates;
  if (targets.length === 0) {
    throw new Error(onlyId ? `Template '${onlyId}' not found.` : 'No templates found.');
  }

  for (const tpl of targets) {
    await generateBaselinesForTemplate(tpl.id);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
