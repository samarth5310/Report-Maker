'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { validateReport } = require('../src/validate');

const ROOT_DIR = path.resolve(__dirname, '..');
const sampleData = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'sample.json'), 'utf8'));

test('sample.json passes schema and on-disk asset validation', () => {
  const res = validateReport(sampleData, { baseDir: ROOT_DIR, checkFiles: true });
  assert.equal(res.valid, true, `Expected valid sample.json, got errors: ${res.errors.join('; ')}`);
  assert.equal(res.errors.length, 0);
});

test('rejects missing required meta fields with clear error messages', () => {
  const bad = structuredClone(sampleData);
  delete bad.meta.short_title;
  delete bad.meta.logos;

  const res = validateReport(bad, { checkFiles: false });
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.includes("short_title")));
  assert.ok(res.errors.some((e) => e.includes("logos")));
});

test('rejects more than 6 team members and 0 team members', () => {
  const seven = structuredClone(sampleData);
  while (seven.team.length < 7) {
    seven.team.push({ name: `Student ${seven.team.length + 1}`, usn: `2LB23CS00${seven.team.length + 1}` });
  }
  const res7 = validateReport(seven, { checkFiles: false });
  assert.equal(res7.valid, false);
  assert.ok(res7.errors.some((e) => e.includes('/team')));

  const zero = structuredClone(sampleData);
  zero.team = [];
  const res0 = validateReport(zero, { checkFiles: false });
  assert.equal(res0.valid, false);
  assert.ok(res0.errors.some((e) => e.includes('/team')));
});

test('rejects invalid block type and mismatched table columns', () => {
  const badBlock = structuredClone(sampleData);
  badBlock.chapters[0].blocks.push({ type: 'video', src: 'foo.mp4' });
  const resBlk = validateReport(badBlock, { checkFiles: false });
  assert.equal(resBlk.valid, false);

  const badTable = structuredClone(sampleData);
  badTable.chapters[1].blocks[0].rows[0].pop();
  const resTbl = validateReport(badTable, { checkFiles: false });
  assert.equal(resTbl.valid, false);
  assert.ok(resTbl.errors.some((e) => e.includes('expected 5 cells')));
});

test('rejects unsupported image extensions and template path traversal', () => {
  const badImg = structuredClone(sampleData);
  badImg.chapters[3].blocks[1].path = 'assets/sample/diagram.svg';
  const resImg = validateReport(badImg, { checkFiles: false });
  assert.equal(resImg.valid, false);

  const badTpl = structuredClone(sampleData);
  badTpl.meta.template = '../../etc';
  const resTpl = validateReport(badTpl, { checkFiles: false });
  assert.equal(resTpl.valid, false);
  assert.ok(resTpl.errors.some((e) => e.includes('template')));
});
