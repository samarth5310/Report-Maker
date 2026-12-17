import {
  AVAILABLE_TEMPLATES,
  buildAutoAcknowledgement,
  buildAutoDeclaration,
  makeId,
  normalizeRuns,
  normalizeTemplateId,
  validateWizardState,
} from '@/lib/reportBuilder';
import type {
  ChapterBlock,
  RichText,
  TeamMember,
  ValidationResult,
  WizardChapter,
  WizardReference,
  WizardState,
} from '@/types/report';

export interface AiTemplateSpec {
  templateId: string;
  label: string;
  abstractWordGuide: string;
  chapterWordGuide: string;
  recommendedChapters: Array<{ title: string; focus: string }>;
}

export interface AiImportStats {
  chapters: number;
  blocks: number;
  references: number;
  teamMembers: number;
  skippedFigurePlaceholders: number;
}

export interface AiImportResult {
  state: WizardState;
  validation: ValidationResult;
  stats: AiImportStats;
}

const KNOWN_BUNDLED_ASSETS = new Set([
  'bundled://vtu-logo.jpg',
  'bundled://bgmit-logo.png',
  'bundled://bgmit-logo.jpg',
  'bundled://flowchart.jpg',
  'bundled://fig-login.png',
]);

function sanitizeReferenceUrl(raw: string): string {
  const clean = raw.trim();
  if (!clean) return '';
  if (/^https?:\/\/\S+$/i.test(clean)) return clean;
  return '';
}

export function getAiTemplateSpec(templateId?: string): AiTemplateSpec {
  const id = normalizeTemplateId(templateId);
  const tplInfo = AVAILABLE_TEMPLATES.find((t) => t.id === id);

  if (id === 'bgmit-internship-v1') {
    return {
      templateId: id,
      label: tplInfo?.name || 'BGMIT Mudhol — Internship Report',
      abstractWordGuide: '150–250 words (2 concise paragraphs summarizing internship work & outcomes)',
      chapterWordGuide: '250–500 words per chapter (structured paragraphs, bullet lists, and tables)',
      recommendedChapters: [
        { title: 'Introduction', focus: 'Domain overview, internship motivation, and report organization' },
        { title: 'About the Organization', focus: 'Company profile, vision/mission, products/services, and team structure' },
        { title: 'Objectives of Internship', focus: 'Measurable technical and professional goals during the internship' },
        { title: 'Technologies Used', focus: 'Languages, frameworks, databases, and tools in prose + summary table' },
        { title: 'Internship Activities', focus: 'Weekly/module-wise tasks, workflows, and engineering practices' },
        { title: 'Internship Project', focus: 'Architecture, modules built, API/database logic, and testing results' },
        { title: 'Learning Experiences', focus: 'Key technical challenges solved and teamwork takeaways' },
        { title: 'Learning Outcomes', focus: 'Skills mastered and measurable outcomes mapped to objectives' },
        { title: 'Conclusion', focus: 'Final reflection and future scope' },
      ],
    };
  }

  if (id === 'bgmit-final-year-phase2-v1') {
    return {
      templateId: id,
      label: tplInfo?.name || 'BGMIT Mudhol — Final Year Project Phase-2',
      abstractWordGuide: '180–280 words (2–3 paragraphs covering problem, method, stack, and quantitative results)',
      chapterWordGuide: '450–850 words per main chapter with numbered sub-headings, lists, and comparison/spec tables',
      recommendedChapters: [
        { title: 'Introduction', focus: 'Background, motivation, objectives, and chapter outline' },
        { title: 'Literature Survey', focus: 'Review of 4–6 related papers/systems + comparative gap table' },
        { title: 'Problem Statement', focus: 'Exact technical problem, constraints, and scope' },
        { title: 'Proposed Solution', focus: 'System overview, key innovations, and workflow' },
        { title: 'System Design and Implementation', focus: 'Architecture, algorithms, database/API modules, and tech stack table' },
        { title: 'Experimental Analysis', focus: 'Test setup, performance metrics, comparison table, and observations' },
        { title: 'Conclusion and Future Directions', focus: 'Key findings, limitations, and future enhancements' },
        { title: 'Appendix A: Sample Configurations and Logs', focus: 'Optional technical appendix (set is_appendix: true)' },
      ],
    };
  }

  if (id === 'vtu-major-project-v1') {
    return {
      templateId: id,
      label: tplInfo?.name || 'VTU Major Project (Phase-1 / Phase-2)',
      abstractWordGuide: '180–260 words (2 paragraphs covering problem, architecture, and results)',
      chapterWordGuide: '400–750 words per chapter with sub-headings, structured lists, and tables',
      recommendedChapters: [
        { title: 'Introduction', focus: 'Background, motivation, project objectives, and report structure' },
        { title: 'Literature Survey', focus: 'Prior research analysis and gap identification table' },
        { title: 'Problem Statement', focus: 'Formal problem definition, challenges, and deliverables' },
        { title: 'Methodology', focus: 'System architecture, module breakdown, algorithms, and workflow' },
        { title: 'Hardware and Software Requirements', focus: 'System specs, software stack, and dependency table' },
        { title: 'Result Analysis', focus: 'Evaluation metrics, test cases, results summary table, and discussion' },
        { title: 'Conclusion and Future Scope', focus: 'Summary of achievements and roadmap for extensions' },
      ],
    };
  }

  return {
    templateId: id,
    label: tplInfo?.name || 'BGMIT Mudhol — VTU Mini-Project (v1)',
    abstractWordGuide: '140–220 words (1–2 paragraphs summarizing problem, tech stack, and outcome)',
    chapterWordGuide: '300–550 words per chapter with clear headings, lists, and a table where useful',
    recommendedChapters: [
      { title: 'Introduction', focus: 'Background, motivation, and key objectives' },
      { title: 'Literature Survey', focus: 'Existing approaches, limitations, and comparison summary' },
      { title: 'Problem Statement', focus: 'Clear problem definition and proposed goals' },
      { title: 'Methodology', focus: 'Architecture, core modules, implementation workflow, and tech stack' },
      { title: 'Hardware and Software Requirements', focus: 'Minimum hardware specs and software tools table' },
      { title: 'Result Analysis', focus: 'Test results, screenshots overview, and key observations' },
    ],
  };
}

function buildRecommendedChapterSkeletons(spec: AiTemplateSpec): Array<Record<string, unknown>> {
  return spec.recommendedChapters.map((ch, idx) => {
    const isAppendix = ch.title.toLowerCase().startsWith('appendix');
    const blocks: Array<Record<string, unknown>> = [
      {
        type: 'heading',
        level: 1,
        numbered: true,
        text: idx === 0 ? 'Overview' : 'Key Details',
      },
      {
        type: 'paragraph',
        text: `[FILL ${spec.chapterWordGuide}: ${ch.focus}]`,
      },
    ];

    if (idx === 0 || idx === 2 || idx === 3) {
      blocks.push({
        type: 'list',
        style: idx === 2 ? 'numbered' : 'bullet',
        items: [
          {
            heading: '[KEY POINT 1 TITLE]',
            text: `[Explain key detail related to ${ch.title}]`,
          },
          {
            heading: '[KEY POINT 2 TITLE]',
            text: `[Explain second detail related to ${ch.title}]`,
          },
        ],
      });
    }

    if (idx === 3 || idx === 4 || idx === 5) {
      blocks.push({
        type: 'table',
        caption: `${ch.title} Summary`,
        headers: ['Component / Parameter', 'Specification / Purpose'],
        rows: [
          ['[Item 1]', '[Description / Value 1]'],
          ['[Item 2]', '[Description / Value 2]'],
        ],
      });
    }

    if (idx === spec.recommendedChapters.length - 1 && !isAppendix) {
      blocks.push({
        type: 'summary',
        text: [`[Optional short chapter takeaway paragraph for ${ch.title}.]`],
      });
    }

    const out: Record<string, unknown> = {
      title: ch.title,
      toc_title: ch.title,
      blocks,
    };
    if (isAppendix) {
      out.is_appendix = true;
    }
    return out;
  });
}

/**
 * Generates a pre-filled JSON template matching the report's selected template
 * and user-entered front-matter details (excluding image blobs/paths).
 */
export function buildAiTemplateJson(state: WizardState): Record<string, unknown> {
  const templateId = normalizeTemplateId(state.meta.template);
  const spec = getAiTemplateSpec(templateId);

  const meta: Record<string, unknown> = {
    template: templateId,
    title: state.meta.title.trim() || '[PROJECT TITLE IN CAPS]',
    short_title: state.meta.short_title.trim() || '[SHORT RUNNING HEADER TITLE]',
    report_type: state.meta.report_type.trim() || 'Mini-Project',
    department: state.meta.department.trim() || 'Computer Science and Engineering',
    department_short: state.meta.department_short.trim() || 'Dept of Computer Science & Engineering',
    academic_year: state.meta.academic_year.trim() || '2025-2026',
    semester: state.meta.semester.trim() || 'VI',
    degree: state.meta.degree.trim() || 'Bachelor of Engineering',
    university: {
      name: state.meta.university.name.trim() || 'Visvesvaraya Technological University',
      location: state.meta.university.location?.trim() || 'BELAGAVI',
      pincode: state.meta.university.pincode?.trim() || '590018',
    },
    college: {
      society: state.meta.college.society?.trim() || "B.V.V. Sangha's",
      name: state.meta.college.name.trim() || 'Biluru Gurubasava Mahaswamiji Institute of Technology',
      short_name: state.meta.college.short_name?.trim() || 'BGMIT, Mudhol',
      location: state.meta.college.location?.trim() || 'MUDHOL - 587313',
    },
    front_matter_date_mode: state.meta.front_matter_date_mode || 'none',
  };

  if (state.meta.front_matter_date_mode === 'custom' && state.meta.front_matter_date?.trim()) {
    meta.front_matter_date = state.meta.front_matter_date.trim();
  }

  if (templateId === 'bgmit-internship-v1') {
    meta.internship = {
      organization: state.meta.internship?.organization?.trim() || '[INTERNSHIP COMPANY NAME]',
      industry_supervisor:
        state.meta.internship?.industry_supervisor?.trim() || '[INDUSTRY SUPERVISOR NAME]',
      industry_supervisor_role:
        state.meta.internship?.industry_supervisor_role?.trim() || 'Project Mentor',
      internship_coordinator:
        state.meta.internship?.internship_coordinator?.trim() || '[COLLEGE COORDINATOR NAME]',
      certificate_date: state.meta.internship?.certificate_date?.trim() || '',
      university_address:
        state.meta.internship?.university_address?.trim() ||
        'Jnana Sangama, Machhe, Belagavi 590018',
    };
  }

  const out: Record<string, unknown> = {
    meta,
    team: state.team.map((m) => ({
      name: m.name.trim() || '[STUDENT FULL NAME]',
      usn: m.usn.trim() || '[USN e.g. 2LB23CS001]',
    })),
    guide: {
      name: state.guide.name.trim() || '[GUIDE NAME]',
      designation: state.guide.designation.trim() || 'Assistant Professor',
      department: state.guide.department?.trim() || state.meta.department.trim(),
      pronoun: state.guide.pronoun || 'his',
    },
    hod: {
      name: state.hod.name.trim() || '[HOD NAME]',
      designation: state.hod.designation?.trim() || 'Head of the Department',
      pronoun: state.hod.pronoun || 'his',
    },
    principal: {
      name: state.principal.name.trim() || '[PRINCIPAL NAME]',
      designation: state.principal.designation?.trim() || 'Principal',
      pronoun: state.principal.pronoun || 'his',
    },
    abstract: [
      `[FILL Paragraph 1 (${spec.abstractWordGuide}): Introduce the problem, objective, and core solution.]`,
      `[FILL Paragraph 2: Summarize tools/tech stack, methodology, and key quantitative or practical outcomes.]`,
    ],
    chapters: buildRecommendedChapterSkeletons(spec),
    references: [
      {
        text: '[Author / Organization, "Reference Paper or Documentation Title", Year]',
        url: 'https://example.com',
      },
      {
        text: '[Second Reference Book, Paper, or Official Docs]',
        url: '',
      },
    ],
  };

  if (templateId === 'vtu-major-project-v1' || templateId === 'bgmit-final-year-phase2-v1') {
    out.coordinator = {
      name: state.coordinator?.name?.trim() || '[PROJECT COORDINATOR NAME]',
      designation: state.coordinator?.designation?.trim() || 'Project Coordinator',
      pronoun: state.coordinator?.pronoun || 'his',
    };
  }

  return out;
}

/**
 * Generates a ready-to-paste AI prompt containing exact schema rules, target
 * template chapter requirements, word-count expectations, and pre-filled JSON.
 */
export function buildAiPromptMarkdown(state: WizardState): string {
  const templateJson = buildAiTemplateJson(state);
  const spec = getAiTemplateSpec(state.meta.template);

  const chapterChecklist = spec.recommendedChapters
    .map((ch, idx) => `${idx + 1}. **${ch.title}** — ${ch.focus}`)
    .join('\n');

  const projectSummaryLines = [
    `- **Template:** ${spec.label} (\`${spec.templateId}\`)`,
    `- **Title:** ${state.meta.title.trim() || '(To be filled from my notes)'}`,
    `- **Department / Year / Sem:** ${state.meta.department.trim() || 'CSE'} | ${state.meta.academic_year.trim() || '2025-2026'} | Sem ${state.meta.semester.trim() || 'VI'}`,
    ...(spec.templateId === 'bgmit-internship-v1'
      ? [
          `- **Organization:** ${state.meta.internship?.organization?.trim() || '(To be filled)'}`,
          `- **Industry Supervisor:** ${state.meta.internship?.industry_supervisor?.trim() || '(To be filled)'}`,
        ]
      : []),
    `- **Team Members (${state.team.length}):** ${state.team.map((m) => `${m.name} (${m.usn})`).join(', ')}`,
  ].join('\n');

  return `# VTU Report Studio — AI Auto-Fill Prompt & JSON Template

Copy and paste this entire prompt into ChatGPT, Claude, or Gemini **together with your project/internship summary, code notes, or abstract**, then upload or paste the AI's returned JSON back into **AI Auto-Fill** in VTU Report Studio.

---

## Prompt to Send to the AI Agent

You are preparing a structured academic **${state.meta.report_type || 'VTU'} Report** for Visvesvaraya Technological University (VTU) / BGMIT.

### Current Prefilled Report Info (Keep accurate unless updated below)
${projectSummaryLines}

### Target Sections & Word-Count Guidelines
- **Abstract:** ${spec.abstractWordGuide}
- **Chapters:** ${spec.chapterWordGuide}
- **References:** 5–10 authentic academic/technical references (with valid \`https://\` URLs or empty \`""\`).

Recommended Chapter Structure:
${chapterChecklist}

### Strict Output Rules (IMPORTANT)
1. **Return ONLY ONE valid JSON object** inside a \`\`\`json code block — no extra commentary before or after.
2. Replace every \`[FILL ...]\` placeholder with rich, original, technical academic prose in third person (or formal first-person plural for team projects / first-person singular for solo internships).
3. Use ONLY these block \`type\` values inside \`chapters[].blocks\`:
   - \`{ "type": "heading", "level": 1 | 2 | 3, "numbered": true, "text": "Subheading Title" }\`
   - \`{ "type": "paragraph", "text": "Plain text OR array like [{ \\"text\\": \\"Bold phrase\\", \\"bold\\": true }, { \\"text\\": \\" followed by normal text.\\" }]" }\`
   - \`{ "type": "list", "style": "bullet" | "numbered", "items": [{ "heading": "Optional Bold Label", "text": "Item body" }] }\`
   - \`{ "type": "table", "caption": "Table Title", "headers": ["Col 1", "Col 2"], "rows": [["R1C1", "R1C2"], ["R2C1", "R2C2"]] }\`
   - \`{ "type": "summary", "text": ["Optional short closing paragraph."] }\`
4. **Do NOT invent image/figure paths** (figures must be uploaded manually by the student inside Step 6).
5. **Do NOT add any automatic current/today dates** unless I explicitly give you a date.
6. Ensure every table row has the exact same number of cells as \`headers\`.

### Prefilled JSON Template to Complete
\`\`\`json
${JSON.stringify(templateJson, null, 2)}
\`\`\`

---

### My Project / Internship Notes (Fill in before sending to AI)
- **What I built / worked on:** [Paste your notes, tech stack, features, dataset, metrics, or repo summary here]
- **Any extra details to include:** [Optional weekly logs, company details, hardware specs, test results, etc.]
`;
}

/**
 * Removes optional markdown code fences or prose wrapping an AI JSON reply.
 */
export function stripJsonCodeFences(rawText: string): string {
  const trimmed = String(rawText || '').trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return candidate.slice(firstBrace, lastBrace + 1);
  }
  return candidate;
}

function toRichText(raw: unknown): RichText {
  if (typeof raw === 'string') {
    const clean = raw.replace(/\r\n/g, '\n').trim();
    return clean ? [{ text: clean }] : [{ text: '' }];
  }
  if (typeof raw === 'number' || typeof raw === 'boolean') {
    return [{ text: String(raw) }];
  }
  if (Array.isArray(raw)) {
    const runs = normalizeRuns(
      raw
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((r) => ({
          text: String(r.text ?? ''),
          bold: Boolean(r.bold),
          italic: Boolean(r.italic),
          underline: Boolean(r.underline),
          font_size: typeof r.font_size === 'number' ? r.font_size : undefined,
        }))
    );
    return runs.length > 0 ? runs : [{ text: '' }];
  }
  return [{ text: '' }];
}

function toRichParagraphList(raw: unknown): RichText[] {
  if (typeof raw === 'string') {
    return raw
      .split(/\r?\n\s*\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => [{ text: s }]);
  }
  if (!Array.isArray(raw)) return [];
  const out: RichText[] = [];
  for (const entry of raw) {
    if (typeof entry === 'string') {
      const clean = entry.trim();
      if (clean) out.push([{ text: clean }]);
    } else if (Array.isArray(entry)) {
      const runs = toRichText(entry);
      if (runs.some((r) => r.text.trim().length > 0)) {
        out.push(runs);
      }
    } else if (entry && typeof entry === 'object' && 'text' in entry) {
      const runs = toRichText([entry]);
      if (runs.some((r) => r.text.trim().length > 0)) {
        out.push(runs);
      }
    }
  }
  return out;
}

function toStringCell(raw: unknown): string {
  if (typeof raw === 'string') return raw.trim();
  if (typeof raw === 'number' || typeof raw === 'boolean') return String(raw);
  if (Array.isArray(raw)) {
    return raw
      .map((r) => (typeof r === 'string' ? r : String((r as { text?: unknown })?.text ?? '')))
      .join('')
      .trim();
  }
  return '';
}

function sanitizeHeadingAlign(raw: unknown): 'left' | 'center' | 'right' | undefined {
  return raw === 'left' || raw === 'center' || raw === 'right' ? raw : undefined;
}

function sanitizeParagraphAlign(
  raw: unknown
): 'left' | 'center' | 'right' | 'justify' | undefined {
  return raw === 'left' || raw === 'center' || raw === 'right' || raw === 'justify'
    ? raw
    : undefined;
}

function cleanBoundedNumber(raw: unknown, min: number, max: number): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
  return Math.min(max, Math.max(min, Math.round(raw * 10) / 10));
}

function convertAiBlock(
  raw: unknown,
  stats: { blocks: number; skippedFigurePlaceholders: number }
): ChapterBlock | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const type = String(obj.type || '').trim().toLowerCase();

  if (type === 'heading') {
    const text = String(obj.text || '').trim();
    if (!text) return null;
    const rawLevel = Number(obj.level);
    const level: 1 | 2 | 3 = rawLevel === 2 ? 2 : rawLevel === 3 ? 3 : 1;
    stats.blocks += 1;
    return {
      id: makeId('blk'),
      type: 'heading',
      level,
      text,
      numbered: obj.numbered !== false,
      font_size: cleanBoundedNumber(obj.font_size, 8, 36),
      align: sanitizeHeadingAlign(obj.align),
      italic: typeof obj.italic === 'boolean' ? obj.italic : undefined,
      underline: typeof obj.underline === 'boolean' ? obj.underline : undefined,
    };
  }

  if (type === 'paragraph') {
    const text = toRichText(obj.text);
    if (!text.some((r) => r.text.trim().length > 0)) return null;
    stats.blocks += 1;
    return {
      id: makeId('blk'),
      type: 'paragraph',
      text,
      font_size: cleanBoundedNumber(obj.font_size, 8, 36),
      align: sanitizeParagraphAlign(obj.align),
    };
  }

  if (type === 'list') {
    const rawItems = Array.isArray(obj.items) ? obj.items : [];
    const items: RichText[] = [];
    for (const entry of rawItems) {
      if (typeof entry === 'string') {
        const clean = entry.trim();
        if (clean) items.push([{ text: clean }]);
      } else if (Array.isArray(entry)) {
        const rich = toRichText(entry);
        if (rich.some((r) => r.text.trim().length > 0)) {
          items.push(rich);
        }
      } else if (entry && typeof entry === 'object') {
        const rec = entry as Record<string, unknown>;
        const heading = String(rec.heading || '').trim();
        const bodyRuns = toRichText(rec.text).filter((r) => r.text.length > 0);
        const combined: RichText = [];
        if (heading) {
          combined.push({ text: `${heading}: `, bold: true });
        }
        combined.push(...bodyRuns);
        const normalized = normalizeRuns(combined);
        if (normalized.some((r) => r.text.trim().length > 0)) {
          items.push(normalized);
        }
      }
    }
    if (items.length === 0) return null;
    stats.blocks += 1;
    return {
      id: makeId('blk'),
      type: 'list',
      style: obj.style === 'numbered' ? 'numbered' : 'bullet',
      items,
      font_size: cleanBoundedNumber(obj.font_size, 8, 36),
    };
  }

  if (type === 'table') {
    const headers = Array.isArray(obj.headers)
      ? obj.headers.map(toStringCell).filter(Boolean)
      : [];
    const rawRows = Array.isArray(obj.rows) ? obj.rows : [];
    if (headers.length === 0 || rawRows.length === 0) return null;

    const rows: RichText[][] = rawRows
      .filter((r): r is unknown[] => Array.isArray(r))
      .map((row) =>
        Array.from({ length: headers.length }, (_, idx) => toRichText(row[idx] ?? ''))
      );
    if (rows.length === 0) return null;

    stats.blocks += 1;
    return {
      id: makeId('blk'),
      type: 'table',
      caption: typeof obj.caption === 'string' ? obj.caption.trim() : '',
      headers,
      rows,
      font_size: cleanBoundedNumber(obj.font_size, 7, 24),
    };
  }

  if (type === 'summary') {
    const paras = toRichParagraphList(obj.text);
    if (paras.length === 0) return null;
    stats.blocks += 1;
    return {
      id: makeId('blk'),
      type: 'summary',
      text: paras,
      font_size: cleanBoundedNumber(obj.font_size, 8, 36),
      align: sanitizeParagraphAlign(obj.align),
    };
  }

  if (type === 'figure') {
    const figPath = String(obj.path || '').trim();
    if (figPath.startsWith('asset://') || KNOWN_BUNDLED_ASSETS.has(figPath)) {
      stats.blocks += 1;
      return {
        id: makeId('blk'),
        type: 'figure',
        path: figPath,
        caption: String(obj.caption || 'Figure').trim() || 'Figure',
      };
    }
    stats.skippedFigurePlaceholders += 1;
    return null;
  }

  return null;
}

/**
 * Parses and safely merges an AI-generated JSON report payload into the current
 * WizardState, preserving existing uploaded image paths and assigning fresh IDs.
 */
export function importAiJsonIntoWizardState(
  rawInput: string | Record<string, unknown>,
  currentState: WizardState
): AiImportResult {
  let parsed: Record<string, unknown>;
  if (typeof rawInput === 'string') {
    const cleaned = stripJsonCodeFences(rawInput);
    if (!cleaned) {
      throw new Error('Please upload a .json file or paste the AI-generated JSON first.');
    }
    try {
      const obj = JSON.parse(cleaned) as unknown;
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
        throw new Error('Top-level JSON value must be an object { ... }.');
      }
      parsed = obj as Record<string, unknown>;
    } catch (err) {
      throw new Error(
        `Invalid JSON syntax: ${err instanceof Error ? err.message : 'Could not parse JSON.'}`
      );
    }
  } else {
    parsed = rawInput;
  }

  const rawMeta =
    parsed.meta && typeof parsed.meta === 'object'
      ? (parsed.meta as Record<string, unknown>)
      : {};

  const nextTemplate = normalizeTemplateId(
    typeof rawMeta.template === 'string' && rawMeta.template.trim()
      ? rawMeta.template
      : currentState.meta.template
  );

  const nextTitle =
    typeof rawMeta.title === 'string' && rawMeta.title.trim()
      ? rawMeta.title.trim()
      : currentState.meta.title;

  const rawShortTitle =
    typeof rawMeta.short_title === 'string' && rawMeta.short_title.trim()
      ? rawMeta.short_title.trim()
      : nextTitle;
  const nextShortTitle = rawShortTitle.slice(0, 120);

  const rawUni = rawMeta.university;
  const nextUniversity =
    typeof rawUni === 'string' && rawUni.trim()
      ? {
          name: rawUni.trim(),
          location: currentState.meta.university.location || 'BELAGAVI',
          pincode: currentState.meta.university.pincode || '590018',
        }
      : rawUni && typeof rawUni === 'object'
      ? {
          name:
            String((rawUni as Record<string, unknown>).name || '').trim() ||
            currentState.meta.university.name,
          location:
            String((rawUni as Record<string, unknown>).location || '').trim() ||
            currentState.meta.university.location,
          pincode:
            String((rawUni as Record<string, unknown>).pincode || '').trim() ||
            currentState.meta.university.pincode,
        }
      : currentState.meta.university;

  const rawCol =
    rawMeta.college && typeof rawMeta.college === 'object'
      ? (rawMeta.college as Record<string, unknown>)
      : null;
  const nextCollege = rawCol
    ? {
        society:
          typeof rawCol.society === 'string' && rawCol.society.trim()
            ? rawCol.society.trim()
            : currentState.meta.college.society,
        name:
          typeof rawCol.name === 'string' && rawCol.name.trim()
            ? rawCol.name.trim()
            : currentState.meta.college.name,
        short_name:
          typeof rawCol.short_name === 'string' && rawCol.short_name.trim()
            ? rawCol.short_name.trim()
            : currentState.meta.college.short_name,
        location:
          typeof rawCol.location === 'string' && rawCol.location.trim()
            ? rawCol.location.trim()
            : currentState.meta.college.location,
      }
    : currentState.meta.college;

  const rawIntern =
    rawMeta.internship && typeof rawMeta.internship === 'object'
      ? (rawMeta.internship as Record<string, unknown>)
      : null;
  const nextInternship = {
    organization:
      typeof rawIntern?.organization === 'string' && rawIntern.organization.trim()
        ? rawIntern.organization.trim()
        : currentState.meta.internship?.organization || '',
    industry_supervisor:
      typeof rawIntern?.industry_supervisor === 'string' && rawIntern.industry_supervisor.trim()
        ? rawIntern.industry_supervisor.trim()
        : currentState.meta.internship?.industry_supervisor || '',
    industry_supervisor_role:
      typeof rawIntern?.industry_supervisor_role === 'string' &&
      rawIntern.industry_supervisor_role.trim()
        ? rawIntern.industry_supervisor_role.trim()
        : currentState.meta.internship?.industry_supervisor_role || 'Project Coordinator',
    internship_coordinator:
      typeof rawIntern?.internship_coordinator === 'string' && rawIntern.internship_coordinator.trim()
        ? rawIntern.internship_coordinator.trim()
        : currentState.meta.internship?.internship_coordinator || '',
    certificate_date:
      typeof rawIntern?.certificate_date === 'string'
        ? rawIntern.certificate_date.trim()
        : currentState.meta.internship?.certificate_date || '',
    university_address:
      typeof rawIntern?.university_address === 'string' && rawIntern.university_address.trim()
        ? rawIntern.university_address.trim()
        : currentState.meta.internship?.university_address ||
          'Jnana Sangama, Machhe, Belagavi 590018',
  };

  const importedDateMode =
    rawMeta.front_matter_date_mode === 'none' ||
    rawMeta.front_matter_date_mode === 'blank_line' ||
    rawMeta.front_matter_date_mode === 'custom'
      ? rawMeta.front_matter_date_mode
      : currentState.meta.front_matter_date_mode || 'none';

  const importedDateStr =
    typeof rawMeta.front_matter_date === 'string'
      ? rawMeta.front_matter_date.trim()
      : currentState.meta.front_matter_date || '';

  const rawTeam = Array.isArray(parsed.team) ? parsed.team : [];
  const nextTeam: TeamMember[] = rawTeam
    .slice(0, 6)
    .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
    .map((m) => {
      const salutation =
        m.salutation === 'Mr.' || m.salutation === 'Ms.' || m.salutation === 'Mrs.'
          ? `${m.salutation} `
          : '';
      const rawName = String(m.name || '').trim();
      const name =
        salutation && rawName && !/^(Mr\.|Ms\.|Mrs\.)\s/i.test(rawName)
          ? `${salutation}${rawName}`
          : rawName;
      return {
        id: makeId('mem'),
        name,
        usn: String(m.usn || '').trim().toUpperCase(),
      };
    })
    .filter((m) => m.name || m.usn);

  const rawGuide =
    parsed.guide && typeof parsed.guide === 'object'
      ? (parsed.guide as Record<string, unknown>)
      : null;
  const rawCoord =
    parsed.coordinator && typeof parsed.coordinator === 'object'
      ? (parsed.coordinator as Record<string, unknown>)
      : null;
  const rawHod =
    parsed.hod && typeof parsed.hod === 'object' ? (parsed.hod as Record<string, unknown>) : null;
  const rawPrin =
    parsed.principal && typeof parsed.principal === 'object'
      ? (parsed.principal as Record<string, unknown>)
      : null;

  const parsePronoun = (val: unknown, fallback?: string): 'his' | 'her' =>
    val === 'her' ? 'her' : val === 'his' ? 'his' : fallback === 'her' ? 'her' : 'his';

  const nextAbstract = toRichParagraphList(parsed.abstract);
  const blockStats = { blocks: 0, skippedFigurePlaceholders: 0 };

  const rawChapters = Array.isArray(parsed.chapters) ? parsed.chapters : [];
  const nextChapters: WizardChapter[] = rawChapters
    .slice(0, 12)
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
    .map((c) => {
      const title = String(c.title || '').trim();
      const blocks = (Array.isArray(c.blocks) ? c.blocks : [])
        .map((blk) => convertAiBlock(blk, blockStats))
        .filter((b): b is ChapterBlock => Boolean(b));
      return {
        id: makeId('ch'),
        title,
        toc_title:
          typeof c.toc_title === 'string' && c.toc_title.trim() ? c.toc_title.trim() : undefined,
        is_appendix: typeof c.is_appendix === 'boolean' ? c.is_appendix : undefined,
        title_font_size: cleanBoundedNumber(c.title_font_size, 10, 36),
        blocks,
      };
    })
    .filter((c) => c.title.length > 0 && c.blocks.length > 0);

  const rawRefs = Array.isArray(parsed.references) ? parsed.references : [];
  const nextRefs: WizardReference[] = rawRefs
    .map((r): WizardReference | null => {
      if (typeof r === 'string') {
        const clean = r.trim();
        return clean ? { id: makeId('ref'), text: clean, url: '' } : null;
      }
      if (r && typeof r === 'object') {
        const rec = r as Record<string, unknown>;
        const text = String(rec.text || '').trim();
        const url = sanitizeReferenceUrl(String(rec.url || ''));
        return text ? { id: makeId('ref'), text, url } : null;
      }
      return null;
    })
    .filter((r): r is WizardReference => Boolean(r));

  const customAck = toRichParagraphList(parsed.acknowledgement_paragraphs);
  const customDecl =
    Array.isArray(parsed.declaration_text) && parsed.declaration_text.length > 0
      ? toRichText(parsed.declaration_text)
      : typeof parsed.declaration_text === 'string' && parsed.declaration_text.trim()
      ? ([{ text: parsed.declaration_text.trim() }] as RichText)
      : [];

  const nextState: WizardState = {
    ...currentState,
    meta: {
      ...currentState.meta,
      template: nextTemplate,
      title: nextTitle,
      short_title: nextShortTitle,
      report_type:
        typeof rawMeta.report_type === 'string' && rawMeta.report_type.trim()
          ? rawMeta.report_type.trim()
          : currentState.meta.report_type,
      department:
        typeof rawMeta.department === 'string' && rawMeta.department.trim()
          ? rawMeta.department.trim()
          : currentState.meta.department,
      department_short:
        typeof rawMeta.department_short === 'string' && rawMeta.department_short.trim()
          ? rawMeta.department_short.trim()
          : currentState.meta.department_short,
      academic_year:
        typeof rawMeta.academic_year === 'string' && rawMeta.academic_year.trim()
          ? rawMeta.academic_year.trim()
          : currentState.meta.academic_year,
      semester:
        typeof rawMeta.semester === 'string' && rawMeta.semester.trim()
          ? rawMeta.semester.trim()
          : currentState.meta.semester,
      degree:
        typeof rawMeta.degree === 'string' && rawMeta.degree.trim()
          ? rawMeta.degree.trim()
          : currentState.meta.degree,
      cover_font_size:
        cleanBoundedNumber(rawMeta.cover_font_size, 10, 28) ?? currentState.meta.cover_font_size,
      certificate_font_size:
        cleanBoundedNumber(rawMeta.certificate_font_size, 10, 26) ??
        currentState.meta.certificate_font_size,
      border_width:
        cleanBoundedNumber(rawMeta.border_width, 0, 6) ?? currentState.meta.border_width,
      front_matter_date_mode: importedDateMode,
      front_matter_date: importedDateStr,
      university: nextUniversity,
      college: nextCollege,
      // Always keep current uploaded/bundled logos intact so AI output never corrupts Storage refs
      logos: currentState.meta.logos,
      internship: nextInternship,
    },
    team: nextTeam.length > 0 ? nextTeam : currentState.team,
    guide: rawGuide
      ? {
          name: String(rawGuide.name || '').trim() || currentState.guide.name,
          designation: String(rawGuide.designation || '').trim() || currentState.guide.designation,
          department:
            String(rawGuide.department || '').trim() || currentState.guide.department,
          pronoun: parsePronoun(rawGuide.pronoun, currentState.guide.pronoun),
        }
      : currentState.guide,
    coordinator: rawCoord
      ? {
          name:
            String(rawCoord.name || '').trim() ||
            currentState.coordinator?.name ||
            'Prof. Project Coordinator',
          designation:
            String(rawCoord.designation || '').trim() ||
            currentState.coordinator?.designation ||
            'Project Coordinator',
          pronoun: parsePronoun(rawCoord.pronoun, currentState.coordinator?.pronoun),
        }
      : currentState.coordinator,
    hod: rawHod
      ? {
          name: String(rawHod.name || '').trim() || currentState.hod.name,
          designation: String(rawHod.designation || '').trim() || currentState.hod.designation,
          pronoun: parsePronoun(rawHod.pronoun, currentState.hod.pronoun),
        }
      : currentState.hod,
    principal: rawPrin
      ? {
          name: String(rawPrin.name || '').trim() || currentState.principal.name,
          designation:
            String(rawPrin.designation || '').trim() || currentState.principal.designation,
          pronoun: parsePronoun(rawPrin.pronoun, currentState.principal.pronoun),
        }
      : currentState.principal,
    abstract: nextAbstract.length > 0 ? nextAbstract : currentState.abstract,
    chapters: nextChapters.length > 0 ? nextChapters : currentState.chapters,
    references: nextRefs.length > 0 ? nextRefs : currentState.references,
    acknowledgement_custom_mode:
      customAck.length > 0 ? true : currentState.acknowledgement_custom_mode,
    acknowledgement_paragraphs: customAck.length > 0 ? customAck : [],
    declaration_custom_mode:
      customDecl.some((r) => r.text.trim().length > 0)
        ? true
        : currentState.declaration_custom_mode,
    declaration_text:
      customDecl.some((r) => r.text.trim().length > 0) ? customDecl : [],
  };

  if (!nextState.acknowledgement_custom_mode) {
    nextState.acknowledgement_paragraphs = buildAutoAcknowledgement(nextState);
  }
  if (!nextState.declaration_custom_mode) {
    nextState.declaration_text = buildAutoDeclaration(nextState);
  }

  return {
    state: nextState,
    validation: validateWizardState(nextState),
    stats: {
      chapters: nextState.chapters.length,
      blocks: blockStats.blocks,
      references: nextState.references.length,
      teamMembers: nextState.team.length,
      skippedFigurePlaceholders: blockStats.skippedFigurePlaceholders,
    },
  };
}
