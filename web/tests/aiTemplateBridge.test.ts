import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  buildAiPromptMarkdown,
  buildAiTemplateJson,
  importAiJsonIntoWizardState,
  stripJsonCodeFences,
} from '../src/lib/aiTemplateBridge';
import { buildReportJson, createBlankWizardState } from '../src/lib/reportBuilder';

const require = createRequire(import.meta.url);
const { validateReport } = require(path.resolve(
  __dirname,
  '..',
  '..',
  'engine',
  'src',
  'validate.js'
));

test('buildAiTemplateJson & buildAiPromptMarkdown include prefilled details and template-specific chapters', () => {
  const internState = createBlankWizardState('Cloud Analytics Internship');
  internState.meta.template = 'bgmit-internship-v1';
  internState.meta.report_type = 'Internship';
  internState.meta.internship = {
    organization: 'Acme Analytics Pvt Ltd',
    industry_supervisor: 'Ms. Priya Nair',
    industry_supervisor_role: 'Engineering Lead',
    internship_coordinator: 'Prof. Gabasavalagi',
    certificate_date: '',
    university_address: 'Jnana Sangama, Belagavi 590018',
  };

  const tpl = buildAiTemplateJson(internState);
  assert.equal((tpl.meta as Record<string, unknown>).template, 'bgmit-internship-v1');
  assert.equal(
    ((tpl.meta as Record<string, unknown>).internship as Record<string, unknown>).organization,
    'Acme Analytics Pvt Ltd'
  );
  const chapters = tpl.chapters as Array<{ title: string }>;
  assert.ok(chapters.some((c) => c.title === 'About the Organization'));
  assert.ok(chapters.some((c) => c.title === 'Learning Outcomes'));

  const md = buildAiPromptMarkdown(internState);
  assert.ok(md.includes('Cloud Analytics Internship'));
  assert.ok(md.includes('Acme Analytics Pvt Ltd'));
  assert.ok(md.includes('150–250 words'));
  assert.ok(md.includes('```json'));
});

test('importAiJsonIntoWizardState strips markdown fences, preserves uploaded logos, skips dummy figures, and builds valid reportJson', () => {
  const current = createBlankWizardState('Starter Draft');
  current.meta.logos.college = 'asset://user-123/rep-456/real-college-logo.png';

  const aiReply = `Here is your complete report JSON:

\`\`\`json
{
  "meta": {
    "template": "bgmit-mini-project-v1",
    "title": "SMART IRRIGATION USING IOT AND ML",
    "department": "Computer Science and Engineering",
    "academic_year": "2025-2026",
    "semester": "VI",
    "logos": {
      "college": "https://evil.example.com/fake.png"
    }
  },
  "team": [
    { "name": "Mr. Rahul Patil", "usn": "2lb23cs045" }
  ],
  "guide": { "name": "Prof. Ananya Kulkarni", "designation": "Assistant Professor" },
  "hod": { "name": "Prof. HOD Name", "designation": "Head of the Department" },
  "principal": { "name": "Dr. Principal Name", "designation": "Principal" },
  "abstract": [
    "This system automates soil moisture monitoring using IoT sensors.",
    [{ "text": "Machine learning", "bold": true }, { "text": " predicts watering schedules." }]
  ],
  "chapters": [
    {
      "title": "Introduction",
      "blocks": [
        { "type": "heading", "level": 1, "text": "Overview" },
        { "type": "paragraph", "text": "Precision agriculture reduces water wastage significantly." },
        {
          "type": "list",
          "style": "bullet",
          "items": [
            { "heading": "Low Cost", "text": "Uses ESP32 and capacitive sensors." },
            "Real-time dashboard alerts"
          ]
        },
        {
          "type": "table",
          "caption": "Hardware Specs",
          "headers": ["Component", "Specification"],
          "rows": [["ESP32", "Dual-core Wi-Fi MCU"], ["Soil Sensor"]]
        },
        {
          "type": "figure",
          "path": "placeholder/fake-diagram.png",
          "caption": "Dummy diagram that should be skipped safely"
        },
        {
          "type": "summary",
          "text": ["Chapter introduces problem and goals."]
        }
      ]
    }
  ],
  "references": [
    { "text": "IEEE IoT Agriculture Survey, 2024", "url": "https://ieeexplore.ieee.org" }
  ]
}
\`\`\`
Let me know if you need edits!`;

  assert.ok(stripJsonCodeFences(aiReply).startsWith('{'));

  const result = importAiJsonIntoWizardState(aiReply, current);
  assert.equal(result.state.meta.title, 'SMART IRRIGATION USING IOT AND ML');
  assert.equal(result.state.meta.short_title, 'SMART IRRIGATION USING IOT AND ML');
  // Uploaded asset:// logo MUST stay intact
  assert.equal(
    result.state.meta.logos.college,
    'asset://user-123/rep-456/real-college-logo.png'
  );
  assert.equal(result.state.team[0].usn, '2LB23CS045');
  assert.equal(result.stats.chapters, 1);
  assert.equal(result.stats.blocks, 5);
  assert.equal(result.stats.skippedFigurePlaceholders, 1);
  assert.equal(result.validation.valid, true, JSON.stringify(result.validation.errors));

  const built = buildReportJson(result.state);
  const schemaCheck = validateReport(built, { checkFiles: false });
  assert.equal(schemaCheck.valid, true, (schemaCheck.errors || []).join('; '));
});

test('importAiJsonIntoWizardState throws readable error on invalid JSON', () => {
  const current = createBlankWizardState('Starter');
  assert.throws(
    () => importAiJsonIntoWizardState('{ bad json', current),
    /Invalid JSON syntax/i
  );
});
