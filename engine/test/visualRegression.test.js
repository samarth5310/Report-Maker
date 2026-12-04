'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const { validateReport, listTemplates, resolveTemplateDir } = require('../src/validate');
const { compileReportToPdf } = require('../src/compilePdf');
const { renderPdfToPngBuffers, comparePngBuffers } = require('../src/visualDiff');

const ENGINE_DIR = path.resolve(__dirname, '..');
const BASELINES_DIR = path.join(ENGINE_DIR, 'test', 'baselines');
const MAX_MISMATCH_RATIO = Number(process.env.VISUAL_DIFF_THRESHOLD || 0.015);

function hasXelatexInstalled() {
  const bin = process.env.XELATEX_BIN || 'xelatex';
  const res = spawnSync(bin, ['--version'], { stdio: 'ignore', windowsHide: true });
  return res.status === 0;
}

test('listTemplates includes bgmit-mini-project-v1, vtu-major-project-v1, bgmit-internship-v1 and alias bgmit-vtu', () => {
  const templates = listTemplates();
  const ids = templates.map((t) => t.id);
  assert.ok(ids.includes('bgmit-mini-project-v1'));
  assert.ok(ids.includes('vtu-major-project-v1'));
  assert.ok(ids.includes('bgmit-internship-v1'));

  const resolvedAlias = resolveTemplateDir('bgmit-vtu');
  assert.equal(path.basename(resolvedAlias), 'bgmit-mini-project-v1');
});

test('visual regression: each template compiles sample.json and matches reference PNG pages within threshold', async (t) => {
  if (!hasXelatexInstalled()) {
    if (process.env.REQUIRE_VISUAL_REGRESSION === '1') {
      assert.fail('REQUIRE_VISUAL_REGRESSION=1 set, but xelatex was not found in PATH.');
    }
    t.skip('xelatex not installed on PATH; skipping PDF pixel comparison');
    return;
  }

  const templates = listTemplates();
  assert.ok(templates.length >= 2, 'Expected at least 2 templates for visual verification');

  for (const tpl of templates) {
    const samplePath = path.join(ENGINE_DIR, 'templates', tpl.id, 'sample.json');
    assert.ok(fs.existsSync(samplePath), `Missing sample.json for ${tpl.id}`);

    const baselineDir = path.join(BASELINES_DIR, tpl.id);
    assert.ok(
      fs.existsSync(baselineDir),
      `Missing baseline folder for ${tpl.id}. Run: npm run visual:update`
    );

    const expectedFiles = fs
      .readdirSync(baselineDir)
      .filter((f) => f.endsWith('.png'))
      .sort();
    assert.ok(expectedFiles.length > 0, `No baseline PNGs found in ${baselineDir}`);

    const rawData = JSON.parse(fs.readFileSync(samplePath, 'utf8'));
    const validation = validateReport(rawData, {
      baseDir: ENGINE_DIR,
      checkFiles: true,
      templateOverride: tpl.id,
    });
    assert.equal(validation.valid, true, validation.errors.join('; '));

    const tmpPdf = path.join(os.tmpdir(), `visual-check-${tpl.id}-${Date.now()}.pdf`);
    try {
      await compileReportToPdf(validation.data, validation.templateDir, tmpPdf, {
        baseDir: ENGINE_DIR,
      });
      const actualPages = await renderPdfToPngBuffers(fs.readFileSync(tmpPdf), { dpi: 96 });

      assert.equal(
        actualPages.length,
        expectedFiles.length,
        `Page count mismatch for '${tpl.id}': expected ${expectedFiles.length}, got ${actualPages.length}`
      );

      for (let i = 0; i < actualPages.length; i++) {
        const expectedBuf = fs.readFileSync(path.join(baselineDir, expectedFiles[i]));
        const cmp = comparePngBuffers(actualPages[i], expectedBuf);

        assert.equal(
          cmp.widthMatch,
          true,
          `Dimensions changed on ${tpl.id} ${expectedFiles[i]}`
        );
        if (cmp.mismatchRatio > MAX_MISMATCH_RATIO && cmp.diffPngBuffer) {
          const failDiff = path.join(os.tmpdir(), `diff-${tpl.id}-${expectedFiles[i]}`);
          fs.writeFileSync(failDiff, cmp.diffPngBuffer);
          assert.fail(
            `Visual diff ${((cmp.mismatchRatio) * 100).toFixed(2)}% > ${(MAX_MISMATCH_RATIO * 100).toFixed(2)}% on ${tpl.id} ${expectedFiles[i]} (diff saved to ${failDiff})`
          );
        }
      }
    } finally {
      fs.rmSync(tmpPdf, { force: true });
    }
  }
});
