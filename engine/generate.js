#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { validateReport } = require('./src/validate');
const { compileReportToPdf } = require('./src/compilePdf');

function printUsage() {
  console.log(`Usage: node generate.js <input.json> <output.pdf> [options]

Options:
  --template <id>     Override meta.template (looks up templates/<id>/)
  --keep-tex <dir>    Keep generated report.tex and auxiliary TeX files in <dir>
  --watermark [text]  Add a diagonal watermark across every page
  --help, -h          Show this help message
`);
}

function parseArgs(argv) {
  const positional = [];
  let templateOverride;
  let keepTempDir;
  let watermark = false;
  let help = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg === '--template') {
      templateOverride = argv[++i];
      if (!templateOverride) {
        throw new Error('Missing value for --template');
      }
    } else if (arg === '--keep-tex') {
      keepTempDir = argv[++i];
      if (!keepTempDir) {
        throw new Error('Missing directory path for --keep-tex');
      }
    } else if (arg === '--watermark') {
      const next = argv[i + 1];
      if (next && !next.startsWith('-')) {
        watermark = next;
        i++;
      } else {
        watermark = true;
      }
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      positional.push(arg);
    }
  }

  return { positional, templateOverride, keepTempDir, watermark, help };
}

async function main() {
  let parsed;
  try {
    parsed = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`Error: ${err.message}`);
    printUsage();
    process.exit(1);
  }

  if (parsed.help || parsed.positional.length !== 2) {
    printUsage();
    process.exit(parsed.help ? 0 : 1);
  }

  const [inputJsonArg, outputPdfArg] = parsed.positional;
  const inputJsonPath = path.resolve(inputJsonArg);
  const outputPdfPath = path.resolve(outputPdfArg);

  if (!fs.existsSync(inputJsonPath)) {
    console.error(`Error: Input JSON file not found: ${inputJsonPath}`);
    process.exit(1);
  }

  let rawData;
  try {
    const rawText = fs.readFileSync(inputJsonPath, 'utf8');
    rawData = JSON.parse(rawText);
  } catch (err) {
    console.error(`Error: Failed to parse JSON from ${inputJsonPath}: ${err.message}`);
    process.exit(1);
  }

  const baseDir = path.dirname(inputJsonPath);
  const validation = validateReport(rawData, {
    baseDir,
    checkFiles: true,
    templateOverride: parsed.templateOverride,
  });

  if (!validation.valid) {
    console.error('Validation failed:');
    for (const msg of validation.errors) {
      console.error(`  - ${msg}`);
    }
    process.exit(1);
  }

  try {
    const result = await compileReportToPdf(
      validation.data,
      validation.templateDir,
      outputPdfPath,
      {
        baseDir,
        keepTempDir: parsed.keepTempDir,
        watermark: parsed.watermark,
      }
    );
    console.log(`Generated PDF (${result.passes} XeLaTeX passes): ${result.outPdfPath}`);
    if (result.texPath) {
      console.log(`Kept TeX source: ${result.texPath}`);
    }
  } catch (err) {
    console.error(`PDF compilation failed: ${err.message}`);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { parseArgs };
