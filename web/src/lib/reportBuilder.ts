import type {
  ChapterBlock,
  InlineRun,
  RichText,
  ValidationIssue,
  ValidationResult,
  WizardChapter,
  WizardState,
} from '@/types/report';

export const BUNDLED_UNIVERSITY_LOGO = 'bundled://vtu-logo.jpg';
export const BUNDLED_COLLEGE_LOGO = 'bundled://bgmit-logo.png';
export const DEFAULT_TEMPLATE_ID = 'bgmit-mini-project-v1';

export interface TemplateOption {
  id: string;
  name: string;
  description: string;
  defaultReportType: string;
  creditCost?: number;
}

export const AVAILABLE_TEMPLATES: TemplateOption[] = [
  {
    id: 'bgmit-mini-project-v1',
    name: 'BGMIT Mudhol — VTU Mini-Project (v1)',
    description: 'Triple-line border, sample BGMIT color scheme, Tinos 12pt 1.5 line spacing (1 credit).',
    defaultReportType: 'Mini-Project',
    creditCost: 1,
  },
  {
    id: 'vtu-major-project-v1',
    name: 'VTU B.E. Major Project (Classic Navy)',
    description: 'Deep navy & teal institutional typography tailored for VIII Sem Major Projects (1 credit).',
    defaultReportType: 'Major Project',
    creditCost: 1,
  },
  {
    id: 'bgmit-internship-v1',
    name: 'Internship Template 2026 (BGMIT Mudhol)',
    description: '2026 layout: 15pt cover & certificate, 2.5pt border, blank signature date line, Mentor & Industry Supervisor fields, and SL.NO / CONTENTS Index (1 credit).',
    defaultReportType: 'Internship',
    creditCost: 1,
  },
  {
    id: 'bgmit-final-year-phase2-v1',
    name: 'BGMIT Mudhol — Final Year Project Phase-2 (2 Credits)',
    description: 'Single-bordered front matter, Red/Blue/Navy VTU Phase-2 cover, Certificate of Approval with Examiner blocks, mixed-case header, Page. N footer, and shaded tables (2 credits per clean export).',
    defaultReportType: 'Project Phase-2',
    creditCost: 2,
  },
];

export function normalizeTemplateId(templateId?: string | null): string {
  const clean = String(templateId || '').trim();
  if (!clean || clean === 'bgmit-vtu') return DEFAULT_TEMPLATE_ID;
  return clean;
}

export function makeId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Converts plain text into a normalized single-run RichText array.
 */
export function plainToRichText(text: string): RichText {
  return [{ text: String(text || '') }];
}

/**
 * Converts InlineRun[] back into plain unstyled text.
 */
export function richTextToPlain(value: RichText | string | undefined | null): string {
  if (typeof value === 'string') return value;
  if (!Array.isArray(value)) return '';
  return value.map((r) => (r && typeof r.text === 'string' ? r.text : '')).join('');
}

export type TextCaseMode = 'upper' | 'lower' | 'title' | 'sentence';

const TITLE_CASE_MINOR = new Set([
  'a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'nor', 'of', 'on', 'or', 'the', 'to',
]);

/**
 * Transforms plain text case (UPPERCASE, lowercase, Title Case, or Sentence case).
 */
export function transformTextCase(text: string, mode: TextCaseMode): string {
  const src = String(text || '');
  if (!src) return src;
  if (mode === 'upper') return src.toUpperCase();
  if (mode === 'lower') return src.toLowerCase();
  if (mode === 'title') {
    const words = src.split(/(\s+)/);
    let wordIdx = 0;
    return words
      .map((part) => {
        if (/^\s+$/.test(part) || !part) return part;
        const idx = wordIdx++;
        const lower = part.toLowerCase();
        if (idx > 0 && TITLE_CASE_MINOR.has(lower)) return lower;
        return lower.charAt(0).toUpperCase() + lower.slice(1);
      })
      .join('');
  }
  // Sentence case: capitalize first letter of string and after sentence-ending punctuation
  return src
    .toLowerCase()
    .replace(/(^\s*|[.!?]\s+)([a-z])/g, (_, pre: string, ch: string) => `${pre}${ch.toUpperCase()}`);
}

/**
 * Transforms text case across RichText runs while preserving bold/italic/underline/font_size.
 */
export function transformRichTextCase(runs: RichText, mode: TextCaseMode): RichText {
  if (!Array.isArray(runs) || runs.length === 0) return [{ text: '' }];
  const combined = runs.map((r) => r.text || '').join('');
  const transformed = transformTextCase(combined, mode);
  if (transformed.length !== combined.length) {
    return [{ text: transformed }];
  }
  let offset = 0;
  return runs.map((r) => {
    const len = (r.text || '').length;
    const slice = transformed.slice(offset, offset + len);
    offset += len;
    return { ...r, text: slice };
  });
}

function clampFontSize(size: unknown): number | undefined {
  if (typeof size !== 'number' || !Number.isFinite(size)) return undefined;
  if (size < 8 || size > 36) return undefined;
  return Math.round(size * 10) / 10;
}

/**
 * Merges adjacent identical runs and strips empty chunks while preserving
 * bold, italic, underline, and font_size.
 */
export function normalizeRuns(runs: RichText | string | undefined | null): InlineRun[] {
  if (typeof runs === 'string') {
    return runs.length > 0 ? [{ text: runs }] : [];
  }
  if (!Array.isArray(runs)) return [];

  const merged: InlineRun[] = [];
  for (const run of runs) {
    if (!run || typeof run.text !== 'string' || run.text.length === 0) continue;
    const bold = Boolean(run.bold);
    const italic = Boolean(run.italic);
    const underline = Boolean(run.underline);
    const fontSize = clampFontSize(run.font_size);
    const prev = merged[merged.length - 1];
    if (
      prev &&
      Boolean(prev.bold) === bold &&
      Boolean(prev.italic) === italic &&
      Boolean(prev.underline) === underline &&
      prev.font_size === fontSize
    ) {
      prev.text += run.text;
    } else {
      const next: InlineRun = { text: run.text };
      if (bold) next.bold = true;
      if (italic) next.italic = true;
      if (underline) next.underline = true;
      if (fontSize !== undefined) next.font_size = fontSize;
      merged.push(next);
    }
  }
  return merged;
}

export type ParagraphSegment =
  | { kind: 'paragraph'; text: RichText }
  | { kind: 'list'; style: 'bullet' | 'numbered'; items: RichText[] };

function splitRunsByNewline(runs: RichText): RichText[] {
  const lines: RichText[] = [[]];
  for (const run of normalizeRuns(runs)) {
    const parts = run.text.split('\n');
    parts.forEach((part, idx) => {
      if (idx > 0) lines.push([]);
      if (part.length > 0) {
        const clone: InlineRun = { text: part };
        if (run.bold) clone.bold = true;
        if (run.italic) clone.italic = true;
        if (run.underline) clone.underline = true;
        if (run.font_size !== undefined) clone.font_size = run.font_size;
        lines[lines.length - 1].push(clone);
      }
    });
  }
  return lines;
}

function stripLeadingCharsFromRuns(runs: RichText, charsToRemove: number): RichText {
  let remaining = charsToRemove;
  const out: RichText = [];
  for (const run of runs) {
    if (remaining <= 0) {
      out.push({ ...run });
      continue;
    }
    if (run.text.length <= remaining) {
      remaining -= run.text.length;
    } else {
      out.push({ ...run, text: run.text.slice(remaining) });
      remaining = 0;
    }
  }
  return normalizeRuns(out);
}

const BULLET_LINE_RE = /^(\s*(?:[-*•])\s+)(.+)$/;
const NUMBERED_LINE_RE = /^(\s*\d{1,2}[.)]\s+)(.+)$/;

/**
 * Splits a RichText paragraph containing line-leading bullets (`- `, `* `, `• `)
 * or numbered items (`1. `, `2) `) into structured paragraph and list segments
 * while keeping plain paragraphs untouched.
 */
export function splitRichParagraphRunsIntoSegments(runs: RichText): ParagraphSegment[] {
  const lines = splitRunsByNewline(runs);
  const segments: ParagraphSegment[] = [];

  for (const lineRuns of lines) {
    const plain = lineRuns.map((r) => r.text).join('');
    if (!plain.trim()) continue;

    const bulletMatch = BULLET_LINE_RE.exec(plain);
    if (bulletMatch) {
      const stripped = stripLeadingCharsFromRuns(lineRuns, bulletMatch[1].length);
      if (stripped.length > 0) {
        const last = segments[segments.length - 1];
        if (last && last.kind === 'list' && last.style === 'bullet') {
          last.items.push(stripped);
        } else {
          segments.push({ kind: 'list', style: 'bullet', items: [stripped] });
        }
      }
      continue;
    }

    const numMatch = NUMBERED_LINE_RE.exec(plain);
    if (numMatch) {
      const stripped = stripLeadingCharsFromRuns(lineRuns, numMatch[1].length);
      if (stripped.length > 0) {
        const last = segments[segments.length - 1];
        if (last && last.kind === 'list' && last.style === 'numbered') {
          last.items.push(stripped);
        } else {
          segments.push({ kind: 'list', style: 'numbered', items: [stripped] });
        }
      }
      continue;
    }

    const cleaned = normalizeRuns(lineRuns);
    if (cleaned.length > 0) {
      const last = segments[segments.length - 1];
      if (last && last.kind === 'paragraph') {
        last.text = normalizeRuns([...last.text, { text: '\n' }, ...cleaned]);
      } else {
        segments.push({ kind: 'paragraph', text: cleaned });
      }
    }
  }

  return segments;
}

/**
 * Computes academic short year label e.g. `2025-2026` -> `2025 – 26`.
 */
export function formatShortAcademicYear(yearStr: string): string {
  const clean = String(yearStr || '').trim();
  const match = clean.match(/^(\d{4})\s*[-–]\s*(\d{2,4})$/);
  if (!match) return clean || '2025 – 26';
  const start = match[1];
  const end = match[2].length === 4 ? match[2].slice(2) : match[2];
  return `${start} \u2013 ${end}`;
}

/**
 * Generates the auto-filled Acknowledgement paragraphs from current project metadata.
 */
export function buildAutoAcknowledgement(state: WizardState): RichText[] {
  const reportType = state.meta.report_type || 'Mini-Project';
  const title = state.meta.title.trim() || 'Untitled Project';
  const dept = state.meta.department.trim() || 'Computer Science and Engineering';
  const collegeShort = state.meta.college.short_name.trim() || 'BGMIT, Mudhol';
  const guideName = state.guide.name.trim() || 'Project Guide';
  const guideDesig = state.guide.designation.trim() || 'Assistant Professor';
  const guideDept = state.guide.department?.trim() || dept;
  const guidePronoun = state.guide.pronoun || 'his';
  const hodName = state.hod.name.trim() || 'HOD';
  const hodDesig = state.hod.designation?.trim() || 'Head of the Department';
  const hodPronoun = state.hod.pronoun || 'his';
  const principalName = state.principal.name.trim() || 'Principal';
  const principalDesig = state.principal.designation?.trim() || 'Principal';
  const principalPronoun = state.principal.pronoun || 'his';

  const base: RichText[] = [
    [
      {
        text: `The sense of contentment and elation that accompanies the successful completion of the ${reportType} work titled `,
      },
      { text: `\u201C${title}\u201D`, bold: true },
      {
        text: `, would be incomplete without mentioning the names of those people who helped us in accomplishing this work. People whose constant guidance and encouragement resulted in its realization.`,
      },
    ],
    [
      { text: 'First and foremost, we deeply express our sincere gratitude to our guide ' },
      { text: guideName, bold: true },
      {
        text: `, ${guideDesig}, Department of ${guideDept}, ${collegeShort}, for ${guidePronoun} able guidance and coordination, regular source of encouragement and assistance throughout this work.`,
      },
    ],
    [
      { text: 'We would like to thank ' },
      { text: hodName, bold: true },
      {
        text: `, ${hodDesig}, Department of ${dept}, ${collegeShort}, for ${hodPronoun} valuable suggestions and advice.`,
      },
    ],
    [
      { text: 'We would like to thank ' },
      { text: principalName, bold: true },
      {
        text: `, ${principalDesig}, ${collegeShort}, for ${principalPronoun} moral support towards completion of our ${reportType} work.`,
      },
    ],
    [
      {
        text: `We thank all Faculty members of Department of ${dept} for their constant support and encouragement.`,
      },
    ],
    [
      {
        text: 'Last, but not the least, we would like to thank our parents and friends who provided us their valuable suggestions.',
      },
    ],
  ];

  const extra = (state.acknowledgement_extra || [])
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => [{ text: p }] as RichText);

  return [...base, ...extra];
}

/**
 * Generates the auto-filled Declaration paragraph from current team, department, college, and year.
 */
export function buildAutoDeclaration(state: WizardState): RichText {
  const membersText =
    state.team
      .filter((m) => m.name.trim() || m.usn.trim())
      .map((m) => `${m.name.trim()} USN: ${m.usn.trim()}`)
      .join(', ') || 'Student Name USN: 2LB23CS000';

  const sem = state.meta.semester || 'V';
  const degree = state.meta.degree || 'Bachelor of Engineering';
  const degreeAbbr = degree.toLowerCase().includes('bachelor of engineering') ? 'B.E' : degree;
  const dept = state.meta.department || 'Computer Science and Engineering';
  const collegeName = state.meta.college.name || 'Biluru Gurubasava Mahaswamiji Institute of Technology';
  const univName = state.meta.university.name || 'Visvesvaraya Technological University';
  const univLoc = state.meta.university.location || 'Belagavi';
  const formattedUnivLoc =
    univLoc.length > 1
      ? univLoc.charAt(0).toUpperCase() + univLoc.slice(1).toLowerCase()
      : univLoc;
  const reportType = state.meta.report_type || 'Mini-Project';
  const title = state.meta.title.trim() || 'UNTITLED PROJECT';
  const year = formatShortAcademicYear(state.meta.academic_year).replace(/\s*–\s*/, '-');

  return [
    {
      text: `We ${membersText}, students of ${sem} semester ${degreeAbbr} in ${dept}, ${collegeName}, affiliated to ${univName}, ${formattedUnivLoc}, hereby declare that we have independently carried out ${reportType} title \u201C${title}\u201D, and submitted in partial fulfilment of the requirements for the award of degree in ${degree} during the academic year ${year}.`,
    },
  ];
}

/**
 * Computes auto-numbered labels ("Fig 4.1") per chapter matching XeLaTeX engine numbering.
 */
export function computeFigureNumbers(chapters: WizardChapter[]): Map<string, string> {
  const map = new Map<string, string>();
  chapters.forEach((chapter, cIdx) => {
    let figCounter = 0;
    chapter.blocks.forEach((block) => {
      if (block.type === 'figure') {
        figCounter += 1;
        map.set(block.id, `Fig ${cIdx + 1}.${figCounter}`);
      }
    });
  });
  return map;
}

/**
 * Creates a clean starter report state with BGMIT / VTU defaults and bundled logos.
 */
export function createBlankWizardState(title = 'Untitled Mini-Project Report'): WizardState {
  const base: WizardState = {
    meta: {
      template: DEFAULT_TEMPLATE_ID,
      title,
      short_title: title.toUpperCase().slice(0, 40),
      report_type: 'Mini-Project',
      department: 'Computer Science and Engineering',
      department_short: 'Dept of Computer Science & Engineering',
      academic_year: '2025-2026',
      semester: 'V',
      degree: 'Bachelor of Engineering',
      university: {
        name: 'Visvesvaraya Technological University',
        location: 'BELAGAVI',
        pincode: '590014',
      },
      college: {
        society: "B.V.V. Sangha's",
        name: 'Biluru Gurubasava Mahaswamiji Institute of Technology',
        short_name: 'BGMIT, Mudhol',
        location: 'MUDHOL - 587313',
      },
      logos: {
        university: BUNDLED_UNIVERSITY_LOGO,
        college: BUNDLED_COLLEGE_LOGO,
      },
      internship: {
        organization: 'Partner Organization',
        industry_supervisor: 'Industry Supervisor',
        industry_supervisor_role: 'Program Coordinator',
        internship_coordinator: 'Prof. Internship Coordinator',
        certificate_date: '',
        university_address: 'Jnana Sangama, Machhe, Belagavi 590018',
      },
    },
    team: [
      { id: makeId('mem'), name: 'Mr. STUDENT ONE', usn: '2LB23CS001' },
    ],
    guide: {
      name: 'Prof. Guide Name',
      designation: 'Assistant Professor',
      department: 'Computer Science and Engineering',
      pronoun: 'his',
    },
    hod: {
      name: 'Prof. HOD Name',
      designation: 'Head of the Department',
      pronoun: 'his',
    },
    principal: {
      name: 'Dr. Principal Name',
      designation: 'Principal',
      pronoun: 'his',
    },
    acknowledgement_custom_mode: false,
    acknowledgement_paragraphs: [],
    acknowledgement_extra: [],
    declaration_custom_mode: false,
    declaration_text: [],
    abstract: [
      [
        {
          text: 'Write a concise summary of your project problem statement, architecture, implementation stack, and outcomes.',
        },
      ],
    ],
    chapters: [
      {
        id: makeId('ch'),
        title: 'Introduction',
        blocks: [
          {
            id: makeId('blk'),
            type: 'paragraph',
            text: [
              {
                text: 'Introduce the background, motivation, and key goals of your project here.',
              },
            ],
          },
        ],
      },
    ],
    references: [
      {
        id: makeId('ref'),
        text: 'Visvesvaraya Technological University Project Guidelines',
        url: 'https://vtu.ac.in',
      },
    ],
  };

  base.acknowledgement_paragraphs = buildAutoAcknowledgement(base);
  base.declaration_text = buildAutoDeclaration(base);
  return base;
}

/**
 * Ensures older or partial saved JSON objects from DB safely hydrate all required fields.
 */
export function hydrateWizardState(raw: Partial<WizardState> | null | undefined, fallbackTitle?: string): WizardState {
  const starter = createBlankWizardState(fallbackTitle || raw?.meta?.title || 'Untitled Mini-Project Report');
  if (!raw || typeof raw !== 'object') return starter;

  return {
    ...starter,
    ...raw,
    meta: {
      ...starter.meta,
      ...(raw.meta || {}),
      template: normalizeTemplateId(raw.meta?.template),
      university: {
        ...starter.meta.university,
        ...(raw.meta?.university || {}),
      },
      college: {
        ...starter.meta.college,
        ...(raw.meta?.college || {}),
      },
      logos: {
        ...starter.meta.logos,
        ...(raw.meta?.logos || {}),
        college:
          raw.meta?.logos?.college === 'bundled://bgmit-logo.jpg'
            ? BUNDLED_COLLEGE_LOGO
            : raw.meta?.logos?.college || starter.meta.logos.college,
      },
      internship: {
        ...starter.meta.internship!,
        ...(raw.meta?.internship || {}),
      },
    },
    team: Array.isArray(raw.team) && raw.team.length > 0 ? raw.team : starter.team,
    guide: { ...starter.guide, ...(raw.guide || {}) },
    coordinator: {
      name: raw.coordinator?.name || 'Prof. Manjunath S. Gabasavalagi',
      designation: raw.coordinator?.designation || 'Project Coordinator',
      pronoun: raw.coordinator?.pronoun || 'his',
    },
    hod: { ...starter.hod, ...(raw.hod || {}) },
    principal: { ...starter.principal, ...(raw.principal || {}) },
    acknowledgement_paragraphs:
      Array.isArray(raw.acknowledgement_paragraphs) && raw.acknowledgement_paragraphs.length > 0
        ? raw.acknowledgement_paragraphs
        : starter.acknowledgement_paragraphs,
    acknowledgement_extra: Array.isArray(raw.acknowledgement_extra) ? raw.acknowledgement_extra : [],
    declaration_text:
      Array.isArray(raw.declaration_text) && raw.declaration_text.length > 0
        ? raw.declaration_text
        : starter.declaration_text,
    abstract: Array.isArray(raw.abstract) ? raw.abstract : starter.abstract,
    chapters: Array.isArray(raw.chapters) && raw.chapters.length > 0 ? raw.chapters : starter.chapters,
    references: Array.isArray(raw.references) ? raw.references : starter.references,
  };
}

/**
 * Builds clean report JSON strictly conforming to `engine/report.schema.json`.
 * Never emits raw LaTeX — only plain strings and structured `{ text, bold, italic }` runs.
 */
export function buildReportJson(state: WizardState): Record<string, unknown> {
  const shortYear = formatShortAcademicYear(state.meta.academic_year);

  const universityObj: Record<string, string> = {
    name: state.meta.university.name.trim(),
  };
  if (state.meta.university.location.trim()) {
    universityObj.location = state.meta.university.location.trim();
  }
  if (state.meta.university.pincode.trim()) {
    universityObj.pincode = state.meta.university.pincode.trim();
  }

  const collegeObj: Record<string, string> = {
    name: state.meta.college.name.trim(),
  };
  if (state.meta.college.society.trim()) {
    collegeObj.society = state.meta.college.society.trim();
  }
  if (state.meta.college.short_name.trim()) {
    collegeObj.short_name = state.meta.college.short_name.trim();
  }
  if (state.meta.college.location.trim()) {
    collegeObj.location = state.meta.college.location.trim();
  }

  const guideObj: Record<string, string> = {
    name: state.guide.name.trim(),
    designation: state.guide.designation.trim(),
  };
  if (state.guide.department?.trim()) {
    guideObj.department = state.guide.department.trim();
  }
  if (state.guide.pronoun?.trim()) {
    guideObj.pronoun = state.guide.pronoun.trim();
  }

  const hodObj: Record<string, string> = {
    name: state.hod.name.trim(),
  };
  if (state.hod.designation?.trim()) {
    hodObj.designation = state.hod.designation.trim();
  }
  if (state.hod.pronoun?.trim()) {
    hodObj.pronoun = state.hod.pronoun.trim();
  }

  const principalObj: Record<string, string> = {
    name: state.principal.name.trim(),
  };
  if (state.principal.designation?.trim()) {
    principalObj.designation = state.principal.designation.trim();
  }
  if (state.principal.pronoun?.trim()) {
    principalObj.pronoun = state.principal.pronoun.trim();
  }

  const normalizedAbstract = state.abstract
    .map((p) => normalizeRuns(p))
    .filter((p) => p.length > 0 && richTextToPlain(p).trim().length > 0);

  const serializeBlocks = (blocks: ChapterBlock[]): Record<string, unknown>[] => {
    const outBlocks: Record<string, unknown>[] = [];
    for (const blk of blocks) {
      switch (blk.type) {
        case 'heading': {
          const hOut: Record<string, unknown> = {
            type: 'heading',
            level: blk.level,
            text: blk.text.trim(),
            numbered: blk.numbered,
          };
          const fs = clampFontSize(blk.font_size);
          if (fs !== undefined) hOut.font_size = fs;
          if (blk.align) hOut.align = blk.align;
          if (blk.italic) hOut.italic = true;
          if (blk.underline) hOut.underline = true;
          outBlocks.push(hOut);
          break;
        }
        case 'paragraph': {
          const segments = splitRichParagraphRunsIntoSegments(blk.text);
          const fs = clampFontSize(blk.font_size);
          if (segments.length === 0) {
            const pOut: Record<string, unknown> = {
              type: 'paragraph',
              text: normalizeRuns(blk.text),
            };
            if (fs !== undefined) pOut.font_size = fs;
            if (blk.align) pOut.align = blk.align;
            outBlocks.push(pOut);
          } else {
            for (const seg of segments) {
              if (seg.kind === 'paragraph') {
                const pOut: Record<string, unknown> = {
                  type: 'paragraph',
                  text: seg.text,
                };
                if (fs !== undefined) pOut.font_size = fs;
                if (blk.align) pOut.align = blk.align;
                outBlocks.push(pOut);
              } else {
                const lOut: Record<string, unknown> = {
                  type: 'list',
                  style: seg.style,
                  items: seg.items,
                };
                if (fs !== undefined) lOut.font_size = fs;
                outBlocks.push(lOut);
              }
            }
          }
          break;
        }
        case 'list': {
          const lOut: Record<string, unknown> = {
            type: 'list',
            style: blk.style,
            items: blk.items
              .map((item) => normalizeRuns(item))
              .filter((item) => item.length > 0 && richTextToPlain(item).trim().length > 0),
          };
          const fs = clampFontSize(blk.font_size);
          if (fs !== undefined) lOut.font_size = fs;
          outBlocks.push(lOut);
          break;
        }
        case 'table': {
          const tableOut: Record<string, unknown> = {
            type: 'table',
            headers: blk.headers.map((h) => h.trim()),
            rows: blk.rows.map((row) =>
              row.map((cell) => {
                const cleaned = normalizeRuns(cell);
                return cleaned.length > 0 ? cleaned : [{ text: '' }];
              })
            ),
          };
          if (blk.caption.trim()) {
            tableOut.caption = blk.caption.trim();
          }
          const fs = clampFontSize(blk.font_size);
          if (fs !== undefined) tableOut.font_size = fs;
          outBlocks.push(tableOut);
          break;
        }
        case 'figure':
          outBlocks.push({
            type: 'figure',
            path: blk.path.trim(),
            caption: blk.caption.trim(),
          });
          break;
        case 'summary': {
          const sOut: Record<string, unknown> = {
            type: 'summary',
            text: blk.text
              .map((p) => normalizeRuns(p))
              .filter((p) => p.length > 0 && richTextToPlain(p).trim().length > 0),
          };
          const fs = clampFontSize(blk.font_size);
          if (fs !== undefined) sOut.font_size = fs;
          if (blk.align) sOut.align = blk.align;
          outBlocks.push(sOut);
          break;
        }
      }
    }
    return outBlocks;
  };

  const out: Record<string, unknown> = {
    meta: {
      template: normalizeTemplateId(state.meta.template),
      title: state.meta.title.trim(),
      short_title: state.meta.short_title.trim(),
      report_type: state.meta.report_type.trim() || 'Mini-Project',
      department: state.meta.department.trim(),
      department_short:
        state.meta.department_short.trim() || `Dept of ${state.meta.department.trim()}`,
      academic_year: state.meta.academic_year.trim(),
      academic_year_short: shortYear,
      semester: state.meta.semester.trim() || 'V',
      degree: state.meta.degree.trim(),
      university: universityObj,
      college: collegeObj,
      logos: {
        university: state.meta.logos.university || BUNDLED_UNIVERSITY_LOGO,
        college: state.meta.logos.college || BUNDLED_COLLEGE_LOGO,
      },
      ...(typeof state.meta.cover_font_size === 'number' &&
      state.meta.cover_font_size >= 10 &&
      state.meta.cover_font_size <= 28
        ? { cover_font_size: Math.round(state.meta.cover_font_size * 10) / 10 }
        : {}),
      ...(typeof state.meta.certificate_font_size === 'number' &&
      state.meta.certificate_font_size >= 10 &&
      state.meta.certificate_font_size <= 26
        ? { certificate_font_size: Math.round(state.meta.certificate_font_size * 10) / 10 }
        : {}),
      ...(typeof state.meta.border_width === 'number' &&
      state.meta.border_width >= 0 &&
      state.meta.border_width <= 6
        ? { border_width: Math.round(state.meta.border_width * 10) / 10 }
        : {}),
      ...(state.meta.front_matter_date_mode
        ? { front_matter_date_mode: state.meta.front_matter_date_mode }
        : {}),
      ...(state.meta.front_matter_date?.trim()
        ? { front_matter_date: state.meta.front_matter_date.trim() }
        : {}),
      ...(normalizeTemplateId(state.meta.template) === 'bgmit-internship-v1' && state.meta.internship
        ? {
            internship: {
              ...(state.meta.internship.organization.trim()
                ? { organization: state.meta.internship.organization.trim() }
                : {}),
              ...(state.meta.internship.industry_supervisor.trim()
                ? { industry_supervisor: state.meta.internship.industry_supervisor.trim() }
                : {}),
              ...(state.meta.internship.industry_supervisor_role.trim()
                ? { industry_supervisor_role: state.meta.internship.industry_supervisor_role.trim() }
                : {}),
              ...(state.meta.internship.internship_coordinator.trim()
                ? { internship_coordinator: state.meta.internship.internship_coordinator.trim() }
                : {}),
              ...(state.meta.internship.certificate_date.trim()
                ? { certificate_date: state.meta.internship.certificate_date.trim() }
                : {}),
              ...(state.meta.internship.university_address.trim()
                ? { university_address: state.meta.internship.university_address.trim() }
                : {}),
            },
          }
        : {}),
    },
    team: state.team.map((m) => ({
      name: m.name.trim(),
      usn: m.usn.trim().toUpperCase(),
    })),
    guide: guideObj,
    ...(state.coordinator?.name?.trim()
      ? {
          coordinator: {
            name: state.coordinator.name.trim(),
            designation: (state.coordinator.designation || 'Project Coordinator').trim(),
            ...(state.coordinator.pronoun ? { pronoun: state.coordinator.pronoun } : {}),
          },
        }
      : {}),
    hod: hodObj,
    principal: principalObj,
    abstract: normalizedAbstract,
    chapters: state.chapters.map((ch) => {
      const chOut: Record<string, unknown> = {
        title: ch.title.trim(),
        blocks: serializeBlocks(ch.blocks),
      };
      if (ch.toc_title && ch.toc_title.trim()) {
        chOut.toc_title = ch.toc_title.trim();
      }
      if (ch.is_appendix) {
        chOut.is_appendix = true;
      }
      const tfs = clampFontSize(ch.title_font_size);
      if (tfs !== undefined) {
        chOut.title_font_size = tfs;
      }
      return chOut;
    }),
    references: state.references.map((ref) => {
      const refOut: Record<string, string> = { text: ref.text.trim() };
      if (ref.url && ref.url.trim()) {
        refOut.url = ref.url.trim();
      }
      return refOut;
    }),
  };

  if (state.acknowledgement_custom_mode) {
    const customAck = state.acknowledgement_paragraphs
      .map((p) => normalizeRuns(p))
      .filter((p) => p.length > 0 && richTextToPlain(p).trim().length > 0);
    if (customAck.length > 0) {
      out.acknowledgement_paragraphs = customAck;
    }
  } else if (state.acknowledgement_extra.length > 0) {
    const cleanedExtra = state.acknowledgement_extra.map((s) => s.trim()).filter(Boolean);
    if (cleanedExtra.length > 0) {
      out.acknowledgement_extra = cleanedExtra;
    }
  }

  if (state.declaration_custom_mode) {
    const customDecl = normalizeRuns(state.declaration_text);
    if (customDecl.length > 0 && richTextToPlain(customDecl).trim().length > 0) {
      out.declaration_text = customDecl;
    }
  }

  return out;
}

const IMAGE_PATH_PATTERN = /\.(png|jpe?g)$/i;

/**
 * Validates required fields, character caps, table geometry, and live overflow warnings.
 */
export function validateWizardState(state: WizardState): ValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  const err = (field: string, step: number, reason: string) =>
    errors.push({ field, step, reason, severity: 'error' });
  const warn = (field: string, step: number, reason: string) =>
    warnings.push({ field, step, reason, severity: 'warning' });

  // Step 1: Project details
  const title = state.meta.title.trim();
  const shortTitle = state.meta.short_title.trim();
  if (!title) err('meta.title', 1, 'Project title is required.');
  else if (title.length > 240) err('meta.title', 1, 'Project title cannot exceed 240 characters.');
  else if (title.length > 130) {
    warn('meta.title', 1, 'Title is long (>130 chars) and may wrap onto 3+ lines on the cover page.');
  }

  if (!shortTitle) err('meta.short_title', 1, 'Short running header title is required.');
  else if (shortTitle.length > 90) err('meta.short_title', 1, 'Short title cannot exceed 90 characters.');
  else if (shortTitle.length > 52) {
    warn('meta.short_title', 1, 'Short title >52 chars may approach running header width limits.');
  }

  if (!state.meta.department.trim()) err('meta.department', 1, 'Department name is required.');
  if (!state.meta.academic_year.trim()) err('meta.academic_year', 1, 'Academic year is required.');
  if (!state.meta.degree.trim()) err('meta.degree', 1, 'Degree is required.');
  if (!state.meta.university.name.trim()) err('meta.university.name', 1, 'University name is required.');
  if (!state.meta.college.name.trim()) err('meta.college.name', 1, 'College name is required.');

  // Step 2: Team + Guide/HOD/Principal
  if (!state.team || state.team.length === 0) {
    err('team', 2, 'At least 1 team member is required.');
  } else {
    if (state.team.length > 6) {
      err('team', 2, 'Maximum 6 team members are allowed.');
    } else if (state.team.length === 6) {
      warn('team', 2, 'Maximum 6 team members reached; check cover & certificate spacing in Preview.');
    }
    state.team.forEach((m, i) => {
      if (!m.name.trim()) err(`team[${i}].name`, 2, `Member #${i + 1} name is required.`);
      if (!m.usn.trim()) err(`team[${i}].usn`, 2, `Member #${i + 1} USN is required.`);
    });
  }

  if (!state.guide.name.trim()) err('guide.name', 2, 'Guide name is required.');
  if (!state.guide.designation.trim()) err('guide.designation', 2, 'Guide designation is required.');
  if (!state.hod.name.trim()) err('hod.name', 2, 'HOD name is required.');
  if (!state.principal.name.trim()) err('principal.name', 2, 'Principal name is required.');

  // Step 3: Logos
  if (!state.meta.logos.university || !IMAGE_PATH_PATTERN.test(state.meta.logos.university)) {
    err('meta.logos.university', 3, 'University logo must be a valid PNG or JPG image.');
  }
  if (!state.meta.logos.college || !IMAGE_PATH_PATTERN.test(state.meta.logos.college)) {
    err('meta.logos.college', 3, 'College logo must be a valid PNG or JPG image.');
  }

  // Step 4: Custom Acknowledgement & Declaration
  if (state.acknowledgement_custom_mode) {
    const nonEmptyAck = state.acknowledgement_paragraphs.filter((p) => richTextToPlain(p).trim().length > 0);
    if (nonEmptyAck.length === 0) {
      err('acknowledgement_paragraphs', 4, 'Custom acknowledgement must contain at least one paragraph.');
    }
  }
  if (state.declaration_custom_mode && richTextToPlain(state.declaration_text).trim().length === 0) {
    err('declaration_text', 4, 'Custom declaration text cannot be empty.');
  }

  const allowStructureOnly = normalizeTemplateId(state.meta.template) === 'bgmit-internship-v1';

  // Step 5: Abstract
  const validAbstract = state.abstract.filter((p) => richTextToPlain(p).trim().length > 0);
  if (validAbstract.length === 0) {
    if (allowStructureOnly) {
      warn('abstract', 5, 'Abstract is currently empty (optional for structure-only internship draft).');
    } else {
      err('abstract', 5, 'Abstract must contain at least one non-empty paragraph.');
    }
  } else {
    const totalAbstractChars = validAbstract.reduce((acc, p) => acc + richTextToPlain(p).length, 0);
    if (totalAbstractChars > 2400) {
      warn('abstract', 5, 'Abstract is quite long (>2400 chars) and may spill onto a second page.');
    }
  }

  // Step 6: Chapters & Blocks
  if (!state.chapters || state.chapters.length === 0) {
    err('chapters', 6, 'At least 1 chapter is required.');
  } else {
    state.chapters.forEach((ch, ci) => {
      if (!ch.title.trim()) {
        err(`chapters[${ci}].title`, 6, `Chapter ${ci + 1} title is required.`);
      }
      if (!ch.blocks || ch.blocks.length === 0) {
        if (allowStructureOnly) {
          warn(`chapters[${ci}].blocks`, 6, `Chapter ${ci + 1} has structure title only (no body blocks yet).`);
        } else {
          err(`chapters[${ci}].blocks`, 6, `Chapter ${ci + 1} must contain at least one content block.`);
        }
        return;
      }
      ch.blocks.forEach((blk, bi) => {
        const prefix = `chapters[${ci}].blocks[${bi}]`;
        if (blk.type === 'heading' && !blk.text.trim()) {
          err(`${prefix}.text`, 6, `Chapter ${ci + 1} heading cannot be blank.`);
        } else if (blk.type === 'paragraph' && richTextToPlain(blk.text).trim().length === 0) {
          err(`${prefix}.text`, 6, `Chapter ${ci + 1} paragraph block cannot be blank.`);
        } else if (blk.type === 'list') {
          const validItems = blk.items.filter((it) => richTextToPlain(it).trim().length > 0);
          if (validItems.length === 0) {
            err(`${prefix}.items`, 6, `Chapter ${ci + 1} list must have at least one item.`);
          }
        } else if (blk.type === 'table') {
          if (blk.headers.length === 0 || blk.headers.some((h) => !h.trim())) {
            err(`${prefix}.headers`, 6, `Chapter ${ci + 1} table headers must not be blank.`);
          }
          if (blk.rows.length === 0) {
            err(`${prefix}.rows`, 6, `Chapter ${ci + 1} table needs at least one data row.`);
          } else if (blk.rows.some((r) => r.length !== blk.headers.length)) {
            err(`${prefix}.rows`, 6, `Chapter ${ci + 1} table row column counts must match headers.`);
          }
          if (blk.headers.length > 6) {
            warn(`${prefix}.headers`, 6, `Table in Chapter ${ci + 1} has >6 columns and may appear cramped on A4.`);
          }
        } else if (blk.type === 'figure') {
          if (!blk.path || !IMAGE_PATH_PATTERN.test(blk.path)) {
            err(`${prefix}.path`, 6, `Figure in Chapter ${ci + 1} requires a PNG or JPG upload.`);
          }
          if (!blk.caption.trim()) {
            err(`${prefix}.caption`, 6, `Figure in Chapter ${ci + 1} requires a caption.`);
          } else if (blk.caption.trim().length > 120) {
            warn(`${prefix}.caption`, 6, `Caption in Chapter ${ci + 1} is long (>120 chars) and will wrap across lines.`);
          }
        } else if (blk.type === 'summary') {
          const validSummary = blk.text.filter((p) => richTextToPlain(p).trim().length > 0);
          if (validSummary.length === 0) {
            err(`${prefix}.text`, 6, `Summary block in Chapter ${ci + 1} cannot be blank.`);
          }
        }
      });
    });
  }

  // Step 7: References
  if (!state.references || state.references.length === 0) {
    if (allowStructureOnly) {
      warn('references', 7, 'References list is currently empty (optional for structure-only internship draft).');
    } else {
      err('references', 7, 'At least 1 reference is required.');
    }
  } else {
    state.references.forEach((ref, ri) => {
      if (!ref.text.trim()) {
        err(`references[${ri}].text`, 7, `Reference #${ri + 1} citation text is required.`);
      }
      if (ref.url.trim() && !/^https?:\/\/\S+$/i.test(ref.url.trim())) {
        warn(`references[${ri}].url`, 7, `Reference #${ri + 1} URL should start with http:// or https://.`);
      }
    });
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
