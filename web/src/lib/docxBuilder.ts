import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  SectionType,
  ShadingType,
  Table,
  TableCell,
  TableOfContents,
  TableRow,
  TextRun,
  UnderlineType,
  WidthType,
} from 'docx';
import {
  computeFigureNumbers,
  normalizeTemplateId,
  splitRichParagraphRunsIntoSegments,
} from '@/lib/reportBuilder';
import type { RichText, TextAlign, WizardState } from '@/types/report';

export interface ResolvedDocxImage {
  data: Buffer;
  width: number;
  height: number;
  type: 'png';
}

const FONT_NAME = 'Times New Roman';
const A4_WIDTH_TWIPS = 11906;
const A4_HEIGHT_TWIPS = 16838;
const MARGIN_TWIPS = 1440; // 1 inch

const NONE_BORDER = { style: BorderStyle.NONE, size: 0, color: 'auto' };
const THIN_CELL_BORDER = { style: BorderStyle.SINGLE, size: 6, color: '94A3B8' };

const BUNDLED_SEARCH_DIRS = [
  path.resolve(process.cwd(), 'public', 'defaults'),
  path.resolve(process.cwd(), '..', 'engine', 'assets', 'sample'),
];

async function readBundledAssetBuffer(assetRef: string): Promise<Buffer | null> {
  const rawBaseName = path.basename(assetRef.slice('bundled://'.length));
  if (!/^[A-Za-z0-9._-]+$/.test(rawBaseName)) {
    return null;
  }

  const candidates =
    rawBaseName === 'bgmit-logo.jpg' ? ['bgmit-logo.jpg', 'bgmit-logo.png'] : [rawBaseName];

  for (const baseName of candidates) {
    for (const dir of BUNDLED_SEARCH_DIRS) {
      try {
        const candidate = path.join(dir, baseName);
        const buf = await fs.readFile(candidate);
        if (buf.byteLength > 0) {
          return buf;
        }
      } catch {
        // Try next directory
      }
    }
  }
  return null;
}

/**
 * Resolves bundled (`bundled://`) and private Storage (`asset://`) images,
 * strips metadata with Sharp, and returns normalized PNG buffers with exact dimensions.
 */
export async function resolveDocxImages(
  assetKeys: string[],
  loadPrivateAsset: (storagePath: string) => Promise<Buffer>
): Promise<Record<string, ResolvedDocxImage>> {
  const out: Record<string, ResolvedDocxImage> = {};

  for (const key of assetKeys) {
    let rawBuf: Buffer | null = null;
    if (key.startsWith('bundled://')) {
      rawBuf = await readBundledAssetBuffer(key);
    } else if (key.startsWith('asset://')) {
      rawBuf = await loadPrivateAsset(key.slice('asset://'.length));
    }
    if (!rawBuf) continue;

    const { data, info } = await sharp(rawBuf)
      .rotate()
      .png({ compressionLevel: 9 })
      .toBuffer({ resolveWithObject: true });

    out[key] = {
      data,
      width: Math.max(1, info.width || 400),
      height: Math.max(1, info.height || 300),
      type: 'png',
    };
  }

  return out;
}

function scaleDimensions(
  width: number,
  height: number,
  maxWidthPx: number,
  maxHeightPx: number
): { width: number; height: number } {
  const ratio = Math.min(maxWidthPx / width, maxHeightPx / height, 1);
  return {
    width: Math.max(24, Math.round(width * ratio)),
    height: Math.max(24, Math.round(height * ratio)),
  };
}

function mapDocxAlignment(align?: TextAlign) {
  if (align === 'left') return AlignmentType.LEFT;
  if (align === 'center') return AlignmentType.CENTER;
  if (align === 'right') return AlignmentType.RIGHT;
  return AlignmentType.JUSTIFIED;
}

function toTextRuns(
  runs: RichText,
  overrides: { size?: number; color?: string; bold?: boolean; italics?: boolean } = {}
): TextRun[] {
  const list = runs.length > 0 ? runs : [{ text: '' }];
  return list.map(
    (r) =>
      new TextRun({
        text: r.text,
        font: FONT_NAME,
        size:
          typeof r.font_size === 'number' && r.font_size >= 8 && r.font_size <= 36
            ? Math.round(r.font_size * 2)
            : overrides.size ?? 24,
        color: overrides.color ?? '000000',
        bold: overrides.bold || Boolean(r.bold),
        italics: overrides.italics || Boolean(r.italic),
        underline: r.underline ? { type: UnderlineType.SINGLE } : undefined,
      })
  );
}

function makePlainRun(
  text: string,
  opts: { size?: number; bold?: boolean; italics?: boolean; color?: string } = {}
): TextRun {
  return new TextRun({
    text,
    font: FONT_NAME,
    size: opts.size ?? 24,
    bold: opts.bold,
    italics: opts.italics,
    color: opts.color ?? '000000',
  });
}

function formatYearShort(year: string): string {
  const trimmed = year.trim();
  const match = /^(\d{4})\s*[-–]\s*(\d{4})$/.exec(trimmed);
  if (match) return `${match[1]} – ${match[2].slice(2)}`;
  return trimmed || '2025 – 26';
}

function makeImageParagraph(
  img: ResolvedDocxImage | undefined,
  maxW: number,
  maxH: number,
  spacingAfter = 120
): Paragraph | null {
  if (!img) return null;
  const dims = scaleDimensions(img.width, img.height, maxW, maxH);
  return new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 120, after: spacingAfter },
    children: [
      new ImageRun({
        data: img.data,
        transformation: dims,
        type: img.type,
      }),
    ],
  });
}

/**
 * Generates a native, editable Word `.docx` buffer directly from `WizardState`
 * so headings, paragraphs, tables, figures, headers/footers, and TOC remain cleanly editable.
 */
export async function buildReportDocx(
  state: WizardState,
  images: Record<string, ResolvedDocxImage> = {}
): Promise<Buffer> {
  const templateId = normalizeTemplateId(state.meta.template);
  const isInternship = templateId === 'bgmit-internship-v1';
  const isMajor = templateId === 'vtu-major-project-v1';
  const isPhase2 = templateId === 'bgmit-final-year-phase2-v1';

  const colors = isMajor
    ? {
        primary: '1E3A8A',
        dept: '1D4ED8',
        title: '1E3A8A',
        accent: '0F766E',
        border: '1E3A8A',
        tableHeader: 'E2E8F0',
      }
    : isPhase2
    ? {
        primary: 'C00000',
        dept: '2E699E',
        title: 'C00000',
        accent: '17365D',
        border: '000000',
        tableHeader: 'DCE6F1',
      }
    : {
        primary: '991B1B',
        dept: '1D4ED8',
        title: isInternship ? '1E293B' : '6B21A8',
        accent: '1D4ED8',
        border: '1E293B',
        tableHeader: 'E2E8F0',
      };

  const figureNumbers = computeFigureNumbers(state.chapters);
  const shortYear = formatYearShort(state.meta.academic_year);
  const deptShort =
    state.meta.department_short.trim() ||
    state.meta.department.trim() ||
    'Computer Science & Engineering';
  const coverHalfPts =
    typeof state.meta.cover_font_size === 'number' && state.meta.cover_font_size >= 10
      ? Math.round(state.meta.cover_font_size * 2)
      : isInternship
      ? 30
      : 28;
  const certHalfPts =
    typeof state.meta.certificate_font_size === 'number' && state.meta.certificate_font_size >= 10
      ? Math.round(state.meta.certificate_font_size * 2)
      : isInternship
      ? 27
      : 24;
  const frontDateMode =
    state.meta.front_matter_date_mode ||
    (isInternship
      ? state.meta.internship?.certificate_date?.trim()
        ? 'custom'
        : 'blank_line'
      : 'none');
  const frontDateValue =
    (state.meta.front_matter_date || state.meta.internship?.certificate_date || '').trim();

  const frontMatterChildren: (Paragraph | Table | TableOfContents)[] = [];

  // -------------------------------------------------------------------------
  // 1. COVER PAGE
  // -------------------------------------------------------------------------
  frontMatterChildren.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        makePlainRun(
          state.meta.university.name || 'VISVESVARAYA TECHNOLOGICAL UNIVERSITY',
          { size: coverHalfPts, bold: true, color: colors.primary }
        ),
      ],
    })
  );

  const uniPlace = [state.meta.university.location, state.meta.university.pincode]
    .filter(Boolean)
    .join(', ');
  if (uniPlace) {
    frontMatterChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 140 },
        children: [makePlainRun(uniPlace, { size: Math.round(coverHalfPts * 0.8), bold: true, color: colors.primary })],
      })
    );
  }

  const uniLogoPara = makeImageParagraph(images[state.meta.logos.university], 110, 110, 160);
  if (uniLogoPara) frontMatterChildren.push(uniLogoPara);

  frontMatterChildren.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 120 },
      children: [
        makePlainRun(
          (state.meta.department || 'DEPARTMENT OF COMPUTER SCIENCE & ENGINEERING').toUpperCase(),
          { size: Math.round(coverHalfPts * 0.9), bold: true, color: colors.dept }
        ),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 120, after: 80 },
      children: [
        makePlainRun(
          isInternship
            ? 'INTERNSHIP REPORT ON'
            : `${state.meta.report_type || 'Mini-Project'} Report On`,
          { size: coverHalfPts, bold: true, color: '000000' }
        ),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 80, after: 200 },
      children: [
        makePlainRun(`"${state.meta.title.trim() || 'Untitled Report'}"`, {
          size: Math.round(coverHalfPts * 1.15),
          bold: true,
          color: colors.title,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 100 },
      children: [makePlainRun('Submitted by', { size: 22, italics: true, color: '334155' })],
    }),
    new Table({
      width: { size: 70, type: WidthType.PERCENTAGE },
      alignment: AlignmentType.CENTER,
      rows: [
        new TableRow({
          children: [
            new TableCell({
              borders: {
                top: THIN_CELL_BORDER,
                bottom: THIN_CELL_BORDER,
                left: THIN_CELL_BORDER,
                right: THIN_CELL_BORDER,
              },
              shading: { fill: 'F1F5F9', type: ShadingType.SOLID, color: 'F1F5F9' },
              children: [
                new Paragraph({
                  children: [makePlainRun('Student Name', { size: 22, bold: true })],
                }),
              ],
            }),
            new TableCell({
              borders: {
                top: THIN_CELL_BORDER,
                bottom: THIN_CELL_BORDER,
                left: THIN_CELL_BORDER,
                right: THIN_CELL_BORDER,
              },
              shading: { fill: 'F1F5F9', type: ShadingType.SOLID, color: 'F1F5F9' },
              children: [
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  children: [makePlainRun('USN', { size: 22, bold: true })],
                }),
              ],
            }),
          ],
        }),
        ...state.team.map(
          (member) =>
            new TableRow({
              children: [
                new TableCell({
                  borders: {
                    top: THIN_CELL_BORDER,
                    bottom: THIN_CELL_BORDER,
                    left: THIN_CELL_BORDER,
                    right: THIN_CELL_BORDER,
                  },
                  children: [
                    new Paragraph({
                      children: [
                        makePlainRun(member.name || 'Student Name', {
                          size: 22,
                          bold: true,
                          color: colors.dept,
                        }),
                      ],
                    }),
                  ],
                }),
                new TableCell({
                  borders: {
                    top: THIN_CELL_BORDER,
                    bottom: THIN_CELL_BORDER,
                    left: THIN_CELL_BORDER,
                    right: THIN_CELL_BORDER,
                  },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.RIGHT,
                      children: [makePlainRun((member.usn || 'USN').toUpperCase(), { size: 22, bold: true })],
                    }),
                  ],
                }),
              ],
            })
        ),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 240, after: 80 },
      children: [
        makePlainRun('Under the Guidance of', { size: 22, italics: true, color: '334155' }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 40 },
      children: [makePlainRun(state.guide.name || 'Guide Name', { size: 24, bold: true })],
    })
  );

  if (state.guide.designation) {
    frontMatterChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 140 },
        children: [makePlainRun(state.guide.designation, { size: 20, color: '475569' })],
      })
    );
  }

  const colLogoPara = makeImageParagraph(images[state.meta.logos.college], 100, 100, 100);
  if (colLogoPara) frontMatterChildren.push(colLogoPara);

  if (state.meta.college.society) {
    frontMatterChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 40 },
        children: [makePlainRun(state.meta.college.society, { size: 20, bold: true })],
      })
    );
  }

  frontMatterChildren.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        makePlainRun(
          [state.meta.college.name, state.meta.college.location].filter(Boolean).join(', ') ||
            'Institute Name',
          { size: 24, bold: true, color: colors.primary }
        ),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 100 },
      children: [
        makePlainRun(`Academic Year: ${state.meta.academic_year || '2025 - 26'}`, {
          size: 22,
          bold: true,
        }),
      ],
    })
  );

  // -------------------------------------------------------------------------
  // 2. CERTIFICATE PAGE
  // -------------------------------------------------------------------------
  frontMatterChildren.push(
    new Paragraph({
      pageBreakBefore: true,
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        makePlainRun(state.meta.college.society || 'B.V.V. Sangha’s', { size: 22, bold: true }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 100 },
      children: [
        makePlainRun(
          [state.meta.college.name, state.meta.college.location].filter(Boolean).join(', '),
          { size: 24, bold: true, color: colors.primary }
        ),
      ],
    })
  );

  const certLogoPara = makeImageParagraph(images[state.meta.logos.college], 90, 90, 100);
  if (certLogoPara) frontMatterChildren.push(certLogoPara);

  frontMatterChildren.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 80 },
      children: [
        makePlainRun(
          (state.meta.department || 'DEPARTMENT OF COMPUTER SCIENCE & ENGINEERING').toUpperCase(),
          { size: Math.round(certHalfPts * 0.92), bold: true, color: colors.dept }
        ),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 120, after: 200 },
      children: [
        makePlainRun('CERTIFICATE', {
          size: Math.round(certHalfPts * 1.25),
          bold: true,
          color: colors.primary,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.JUSTIFIED,
      spacing: { line: 360, after: 400 },
      children: isInternship
        ? [
            makePlainRun(
              `Certified that this Internship report is an original report of work done by ${
                state.team.map((m) => m.name).filter(Boolean).join(', ') || 'the student'
              } under the guidance of `,
              { size: certHalfPts }
            ),
            makePlainRun(state.guide.name || 'Internship Mentor', {
              size: certHalfPts,
              bold: true,
              color: colors.dept,
            }),
            makePlainRun(' and under the supervision of ', { size: certHalfPts }),
            makePlainRun(
              state.meta.internship?.industry_supervisor || 'Industry Supervisor',
              { size: certHalfPts, bold: true, color: colors.dept }
            ),
            makePlainRun(
              ` submitted as part of the Internship Course of Undergraduate Programme of ${
                state.meta.university.name || 'Visvesvaraya Technological University'
              }, ${
                state.meta.internship?.university_address || 'Jnana Sangama, Belagavi - 590018'
              }.`,
              { size: certHalfPts }
            ),
          ]
        : [
            makePlainRun(
              `Certified that the ${state.meta.report_type || 'Mini-Project'} work entitled `,
              { size: certHalfPts }
            ),
            makePlainRun(`"${state.meta.title.trim() || 'Project Title'}"`, {
              size: certHalfPts,
              bold: true,
              color: colors.title,
            }),
            makePlainRun(' has been bonafidely carried out by ', { size: certHalfPts }),
            makePlainRun(
              state.team
                .map((m) => `${m.name} (${m.usn})`)
                .filter(Boolean)
                .join(', ') || 'Team Members',
              { size: certHalfPts, bold: true, color: colors.dept }
            ),
            makePlainRun(
              ` in partial fulfillment for the award of ${
                state.meta.degree || 'Bachelor of Engineering'
              } in ${state.meta.department || 'Computer Science & Engineering'} of ${
                state.meta.university.name || 'VTU'
              }, ${state.meta.university.location || 'Belagavi'} during the academic year ${
                state.meta.academic_year || '2025-26'
              }. `,
              { size: certHalfPts }
            ),
            makePlainRun(
              'It is certified that all corrections/suggestions indicated for Internal Assessment have been incorporated in the report.',
              { size: certHalfPts }
            ),
          ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        top: NONE_BORDER,
        bottom: NONE_BORDER,
        left: NONE_BORDER,
        right: NONE_BORDER,
        insideHorizontal: NONE_BORDER,
        insideVertical: NONE_BORDER,
      },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              borders: { top: NONE_BORDER, bottom: NONE_BORDER, left: NONE_BORDER, right: NONE_BORDER },
              children: [
                new Paragraph({
                  spacing: { before: 400, after: 40 },
                  children: [
                    makePlainRun(state.guide.name || 'Guide Signature', {
                      bold: true,
                      size: 22,
                    }),
                  ],
                }),
                new Paragraph({
                  children: [
                    makePlainRun(
                      isInternship ? 'Internship Mentor' : 'Signature of Guide',
                      { size: 20, color: '475569' }
                    ),
                  ],
                }),
              ],
            }),
            new TableCell({
              borders: { top: NONE_BORDER, bottom: NONE_BORDER, left: NONE_BORDER, right: NONE_BORDER },
              children: [
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  spacing: { before: 400, after: 40 },
                  children: [
                    makePlainRun(
                      isInternship
                        ? state.meta.internship?.industry_supervisor || 'Industry Supervisor'
                        : state.hod.name || 'HOD Signature',
                      { bold: true, size: 22 }
                    ),
                  ],
                }),
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  children: [
                    makePlainRun(
                      isInternship ? 'Industry Supervisor' : 'Signature of HOD',
                      { size: 20, color: '475569' }
                    ),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    }),
    ...(frontDateMode === 'custom' || frontDateMode === 'blank_line'
      ? [
          new Paragraph({
            spacing: { before: 240, after: 80 },
            children: [
              makePlainRun(
                frontDateMode === 'custom' && frontDateValue
                  ? `Date: ${frontDateValue}`
                  : 'Date: ______________________',
                { size: Math.round(certHalfPts * 0.92) }
              ),
            ],
          }),
        ]
      : [])
  );

  // -------------------------------------------------------------------------
  // 3. ACKNOWLEDGEMENT PAGE
  // -------------------------------------------------------------------------
  frontMatterChildren.push(
    new Paragraph({
      pageBreakBefore: true,
      alignment: AlignmentType.CENTER,
      spacing: { after: 240 },
      children: [makePlainRun('ACKNOWLEDGEMENT', { size: 28, bold: true })],
    })
  );

  for (const paraRuns of state.acknowledgement_paragraphs) {
    frontMatterChildren.push(
      new Paragraph({
        alignment: AlignmentType.JUSTIFIED,
        spacing: { line: 360, after: 180 },
        children: toTextRuns(paraRuns),
      })
    );
  }
  for (const extraText of state.acknowledgement_extra) {
    frontMatterChildren.push(
      new Paragraph({
        alignment: AlignmentType.JUSTIFIED,
        spacing: { line: 360, after: 180 },
        children: [makePlainRun(extraText)],
      })
    );
  }

  // -------------------------------------------------------------------------
  // 4. DECLARATION PAGE
  // -------------------------------------------------------------------------
  frontMatterChildren.push(
    new Paragraph({
      pageBreakBefore: true,
      alignment: AlignmentType.CENTER,
      spacing: { after: 240 },
      children: [makePlainRun('DECLARATION', { size: 28, bold: true })],
    }),
    new Paragraph({
      alignment: AlignmentType.JUSTIFIED,
      spacing: { line: 360, after: 320 },
      children: toTextRuns(state.declaration_text),
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: ['Sl. No.', 'Name', 'USN', 'Signature'].map(
            (hdr) =>
              new TableCell({
                shading: { fill: 'F1F5F9', type: ShadingType.SOLID, color: 'F1F5F9' },
                children: [
                  new Paragraph({
                    children: [makePlainRun(hdr, { size: 22, bold: true })],
                  }),
                ],
              })
          ),
        }),
        ...state.team.map(
          (m, idx) =>
            new TableRow({
              children: [
                new TableCell({ children: [new Paragraph({ children: [makePlainRun(String(idx + 1), { size: 22 })] })] }),
                new TableCell({ children: [new Paragraph({ children: [makePlainRun(m.name || '', { size: 22 })] })] }),
                new TableCell({ children: [new Paragraph({ children: [makePlainRun(m.usn || '', { size: 22 })] })] }),
                new TableCell({ children: [new Paragraph({ children: [makePlainRun('', { size: 22 })] })] }),
              ],
            })
        ),
      ],
    })
  );

  // -------------------------------------------------------------------------
  // 5. TABLE OF CONTENTS PAGE
  // -------------------------------------------------------------------------
  frontMatterChildren.push(
    new Paragraph({
      pageBreakBefore: true,
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
      children: [
        makePlainRun(isInternship ? 'INDEX OF CONTENTS' : 'TABLE OF CONTENTS', {
          size: 28,
          bold: true,
        }),
      ],
    }),
    new TableOfContents('Table of Contents', {
      hyperlink: true,
      headingStyleRange: '1-3',
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 120, after: 120 },
      children: [
        makePlainRun(
          '(Tip: Right-click the Table of Contents in Microsoft Word and choose "Update Field" after editing text.)',
          { size: 18, italics: true, color: '64748B' }
        ),
      ],
    })
  );

  // -------------------------------------------------------------------------
  // 6. ABSTRACT PAGE
  // -------------------------------------------------------------------------
  frontMatterChildren.push(
    new Paragraph({
      pageBreakBefore: true,
      alignment: AlignmentType.CENTER,
      spacing: { after: 240 },
      children: [makePlainRun('ABSTRACT', { size: 28, bold: true })],
    })
  );

  if (state.abstract.length === 0) {
    frontMatterChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [makePlainRun('(Abstract content left blank)', { italics: true, color: '64748B' })],
      })
    );
  } else {
    for (const paraRuns of state.abstract) {
      frontMatterChildren.push(
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          spacing: { line: 360, after: 180 },
          children: toTextRuns(paraRuns),
        })
      );
    }
  }

  // -------------------------------------------------------------------------
  // MAIN MATTER (CHAPTERS + REFERENCES)
  // -------------------------------------------------------------------------
  const mainMatterChildren: (Paragraph | Table)[] = [];

  state.chapters.forEach((chapter, chIdx) => {
    const chapterNum = chIdx + 1;
    mainMatterChildren.push(
      new Paragraph({
        pageBreakBefore: chIdx > 0,
        alignment: AlignmentType.CENTER,
        spacing: { after: 60 },
        children: [makePlainRun(`Chapter ${chapterNum}`, { size: 28, bold: true })],
      }),
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        alignment: AlignmentType.CENTER,
        spacing: { after: 240 },
        children: [
          makePlainRun(`${chapterNum}. ${(chapter.title || `Chapter ${chapterNum}`).toUpperCase()}`, {
            size: chapter.title_font_size ? Math.round(chapter.title_font_size * 2) : 30,
            bold: true,
          }),
        ],
      })
    );

    let secNum = 0;
    let subNum = 0;

    for (const block of chapter.blocks) {
      if (block.type === 'heading') {
        let prefix = '';
        if (block.numbered) {
          if (block.level === 1) {
            secNum += 1;
            subNum = 0;
            prefix = `${chapterNum}.${secNum} `;
          } else {
            subNum += 1;
            prefix = `${chapterNum}.${secNum || 1}.${subNum} `;
          }
        }
        const hSize = block.font_size
          ? Math.round(block.font_size * 2)
          : block.level === 1
          ? 26
          : 24;
        mainMatterChildren.push(
          new Paragraph({
            heading: block.level === 1 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3,
            alignment: block.align ? mapDocxAlignment(block.align) : AlignmentType.LEFT,
            spacing: { before: 200, after: 120 },
            children: [
              new TextRun({
                text: `${prefix}${block.text}`,
                font: FONT_NAME,
                size: hSize,
                bold: true,
                italics: Boolean(block.italic),
                underline: block.underline ? { type: UnderlineType.SINGLE } : undefined,
                color: '000000',
              }),
            ],
          })
        );
      } else if (block.type === 'paragraph') {
        const defaultRunSize = block.font_size ? Math.round(block.font_size * 2) : 24;
        const docxAlign = mapDocxAlignment(block.align);
        const segments = splitRichParagraphRunsIntoSegments(block.text);
        if (segments.length === 0) {
          mainMatterChildren.push(
            new Paragraph({
              alignment: docxAlign,
              spacing: { line: 360, after: 180 },
              children: toTextRuns(block.text, { size: defaultRunSize }),
            })
          );
        } else {
          for (const seg of segments) {
            if (seg.kind === 'paragraph') {
              mainMatterChildren.push(
                new Paragraph({
                  alignment: docxAlign,
                  spacing: { line: 360, after: 180 },
                  children: toTextRuns(seg.text, { size: defaultRunSize }),
                })
              );
            } else {
              for (const itemRuns of seg.items) {
                mainMatterChildren.push(
                  new Paragraph({
                    alignment: docxAlign,
                    spacing: { line: 360, after: 80 },
                    ...(seg.style === 'bullet'
                      ? { bullet: { level: 0 } }
                      : { numbering: { reference: 'report-numbered-list', level: 0 } }),
                    children: toTextRuns(itemRuns, { size: defaultRunSize }),
                  })
                );
              }
            }
          }
        }
      } else if (block.type === 'list') {
        const listSize = block.font_size ? Math.round(block.font_size * 2) : 24;
        for (const itemRuns of block.items) {
          mainMatterChildren.push(
            new Paragraph({
              alignment: AlignmentType.JUSTIFIED,
              spacing: { line: 360, after: 80 },
              ...(block.style === 'bullet'
                ? { bullet: { level: 0 } }
                : { numbering: { reference: 'report-numbered-list', level: 0 } }),
              children: toTextRuns(itemRuns, { size: listSize }),
            })
          );
        }
      } else if (block.type === 'table') {
        const tblSize = block.font_size ? Math.round(block.font_size * 2) : 22;
        if (block.caption) {
          mainMatterChildren.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 160, after: 80 },
              children: [makePlainRun(block.caption, { size: 22, bold: true })],
            })
          );
        }
        const rows: TableRow[] = [
          new TableRow({
            tableHeader: true,
            children: block.headers.map(
              (hdr) =>
                new TableCell({
                  shading: {
                    fill: colors.tableHeader,
                    type: ShadingType.SOLID,
                    color: colors.tableHeader,
                  },
                  children: [
                    new Paragraph({
                      children: [makePlainRun(hdr, { size: tblSize, bold: true })],
                    }),
                  ],
                })
            ),
          }),
          ...block.rows.map(
            (r) =>
              new TableRow({
                children: r.map(
                  (cell) =>
                    new TableCell({
                      children: [
                        new Paragraph({
                          children: toTextRuns(cell, { size: tblSize }),
                        }),
                      ],
                    })
                ),
              })
          ),
        ];
        mainMatterChildren.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows,
          }),
          new Paragraph({ spacing: { after: 160 }, children: [] })
        );
      } else if (block.type === 'figure') {
        const figLabel = figureNumbers.get(block.id) || `Fig ${chapterNum}.?`;
        const figPara = makeImageParagraph(images[block.path], 460, 340, 80);
        if (figPara) {
          mainMatterChildren.push(figPara);
        }
        mainMatterChildren.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 40, after: 200 },
            children: [
              makePlainRun(`${figLabel} ${block.caption || ''}`.trim(), {
                size: 22,
                bold: true,
              }),
            ],
          })
        );
      } else if (block.type === 'summary') {
        const sumSize = block.font_size ? Math.round(block.font_size * 2) : 24;
        const sumAlign = mapDocxAlignment(block.align);
        mainMatterChildren.push(
          new Paragraph({
            spacing: { before: 180, after: 80 },
            shading: { fill: 'F8FAFC', type: ShadingType.SOLID, color: 'F8FAFC' },
            children: [makePlainRun('Summary', { size: 24, bold: true })],
          })
        );
        for (const p of block.text) {
          mainMatterChildren.push(
            new Paragraph({
              alignment: sumAlign,
              shading: { fill: 'F8FAFC', type: ShadingType.SOLID, color: 'F8FAFC' },
              spacing: { line: 360, after: 140 },
              children: toTextRuns(p, { size: sumSize }),
            })
          );
        }
      }
    }
  });

  // References Page
  mainMatterChildren.push(
    new Paragraph({
      children: [new PageBreak()],
    }),
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      alignment: AlignmentType.CENTER,
      spacing: { after: 240 },
      children: [makePlainRun('REFERENCES', { size: 30, bold: true })],
    })
  );

  if (state.references.length === 0) {
    mainMatterChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [makePlainRun('(No references added)', { italics: true, color: '64748B' })],
      })
    );
  } else {
    state.references.forEach((ref, idx) => {
      mainMatterChildren.push(
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          spacing: { line: 320, after: 140 },
          children: [
            makePlainRun(`[${idx + 1}] `, { bold: true }),
            makePlainRun(ref.text || ''),
            ...(ref.url ? [makePlainRun(` (${ref.url})`, { color: colors.dept })] : []),
          ],
        })
      );
    });
  }

  const mainHeader = new Header({
    children: [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        border: {
          bottom: { style: BorderStyle.SINGLE, size: 12, color: '000000', space: 4 },
        },
        children: [
          makePlainRun(
            isPhase2
              ? state.meta.title.trim() || state.meta.short_title || 'Report'
              : (state.meta.short_title || state.meta.title || 'REPORT').toUpperCase(),
            {
              size: 20,
              bold: !isPhase2,
              color: isPhase2 ? '595959' : '000000',
            }
          ),
        ],
      }),
    ],
  });

  const mainFooter = new Footer({
    children: [
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
          top: {
            style: isPhase2 ? BorderStyle.SINGLE : BorderStyle.DOUBLE,
            size: isPhase2 ? 12 : 6,
            color: '000000',
          },
          bottom: NONE_BORDER,
          left: NONE_BORDER,
          right: NONE_BORDER,
          insideHorizontal: NONE_BORDER,
          insideVertical: NONE_BORDER,
        },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                borders: { top: NONE_BORDER, bottom: NONE_BORDER, left: NONE_BORDER, right: NONE_BORDER },
                children: [
                  new Paragraph({
                    children: [makePlainRun(isPhase2 ? deptShort : `Dept of ${deptShort}`, { size: 20 })],
                  }),
                ],
              }),
              new TableCell({
                borders: { top: NONE_BORDER, bottom: NONE_BORDER, left: NONE_BORDER, right: NONE_BORDER },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [makePlainRun(shortYear, { size: 20 })],
                  }),
                ],
              }),
              new TableCell({
                borders: { top: NONE_BORDER, bottom: NONE_BORDER, left: NONE_BORDER, right: NONE_BORDER },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [
                      makePlainRun(isPhase2 ? 'Page. ' : 'Page | ', { size: 20 }),
                      new TextRun({
                        font: FONT_NAME,
                        size: 20,
                        children: [PageNumber.CURRENT],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const doc = new Document({
    features: {
      updateFields: true,
    },
    styles: {
      default: {
        document: {
          run: {
            font: FONT_NAME,
            size: 24,
          },
        },
      },
    },
    numbering: {
      config: [
        {
          reference: 'report-numbered-list',
          levels: [
            {
              level: 0,
              format: LevelFormat.DECIMAL,
              text: '%1.',
              alignment: AlignmentType.LEFT,
            },
          ],
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: A4_WIDTH_TWIPS, height: A4_HEIGHT_TWIPS },
            margin: {
              top: MARGIN_TWIPS,
              bottom: MARGIN_TWIPS,
              left: MARGIN_TWIPS,
              right: MARGIN_TWIPS,
            },
            ...(state.meta.border_width === 0
              ? {}
              : {
                  borders: {
                    pageBorderTop: {
                      style: isPhase2 || isInternship ? BorderStyle.SINGLE : BorderStyle.DOUBLE,
                      size:
                        typeof state.meta.border_width === 'number' && state.meta.border_width > 0
                          ? Math.round(state.meta.border_width * 8)
                          : isPhase2 || isInternship
                          ? 10
                          : 12,
                      color: colors.border,
                      space: 24,
                    },
                    pageBorderBottom: {
                      style: isPhase2 || isInternship ? BorderStyle.SINGLE : BorderStyle.DOUBLE,
                      size:
                        typeof state.meta.border_width === 'number' && state.meta.border_width > 0
                          ? Math.round(state.meta.border_width * 8)
                          : isPhase2 || isInternship
                          ? 10
                          : 12,
                      color: colors.border,
                      space: 24,
                    },
                    pageBorderLeft: {
                      style: isPhase2 || isInternship ? BorderStyle.SINGLE : BorderStyle.DOUBLE,
                      size:
                        typeof state.meta.border_width === 'number' && state.meta.border_width > 0
                          ? Math.round(state.meta.border_width * 8)
                          : isPhase2 || isInternship
                          ? 10
                          : 12,
                      color: colors.border,
                      space: 24,
                    },
                    pageBorderRight: {
                      style: isPhase2 || isInternship ? BorderStyle.SINGLE : BorderStyle.DOUBLE,
                      size:
                        typeof state.meta.border_width === 'number' && state.meta.border_width > 0
                          ? Math.round(state.meta.border_width * 8)
                          : isPhase2 || isInternship
                          ? 10
                          : 12,
                      color: colors.border,
                      space: 24,
                    },
                  },
                }),
          },
        },
        children: frontMatterChildren,
      },
      {
        properties: {
          type: SectionType.NEXT_PAGE,
          page: {
            size: { width: A4_WIDTH_TWIPS, height: A4_HEIGHT_TWIPS },
            margin: {
              top: MARGIN_TWIPS,
              bottom: MARGIN_TWIPS,
              left: MARGIN_TWIPS,
              right: MARGIN_TWIPS,
            },
            pageNumbers: {
              start: 1,
            },
          },
        },
        headers: {
          default: mainHeader,
        },
        footers: {
          default: mainFooter,
        },
        children: mainMatterChildren,
      },
    ],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}
