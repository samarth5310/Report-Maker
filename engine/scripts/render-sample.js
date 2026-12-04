'use strict';

const path = require('path');
const { spawnSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const generateCli = path.join(rootDir, 'generate.js');
const sampleJson = path.join(rootDir, 'sample.json');
const outPdf = path.resolve(process.argv[2] || path.join(rootDir, 'out.pdf'));

const res = spawnSync(process.execPath, [generateCli, sampleJson, outPdf], {
  cwd: rootDir,
  stdio: 'inherit',
});

process.exit(res.status ?? 1);
