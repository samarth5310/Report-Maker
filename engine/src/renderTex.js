'use strict';

const path = require('path');
const nunjucks = require('nunjucks');
const {
  escapeLatex,
  renderRichTextToLatex,
  richTextToPlainString,
  escapeLatexUrl,
  normalizeRichParagraphs,
  parseReferenceParts,
} = require('./escapeLatex');

/**
 * Converts a string into Title Case when no explicit `toc_title` is provided.
 *
 * @param {string} str
 * @returns {string}
 */
function toTitleCase(str) {
  const minor = new Set(['and', 'or', 'of', 'in', 'on', 'for', 'the', 'to', 'a', 'an']);
  return String(str)
    .trim()
    .split(/\s+/)
    .map((word, idx) => {
      const lower = word.toLowerCase();
      if (idx > 0 && minor.has(lower)) {
        return lower;
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

/**
 * Derives short academic year (e.g. "2025-2026" -> "2025-26" and footer "2025 – 26").
 *
 * @param {string} yearStr
 * @param {string | undefined} explicitShort
 * @returns {{ certYear: string, footerYear: string }}
 */
function deriveAcademicYears(yearStr, explicitShort) {
  const base = String(explicitShort || yearStr || '').trim();
  const fullMatch = String(yearStr || '').match(/^(\d{4})\s*[-–]\s*(\d{4})$/);
  const shortMatch = base.match(/^(\d{4})\s*[-–]\s*(\d{2})$/);

  if (explicitShort) {
    const certYear = explicitShort.replace(/\s*–\s*/g, '-').trim();
    const m = certYear.match(/^(\d{4})-(\d{2})$/);
    const footerYear = m ? `${m[1]} – ${m[2]}` : explicitShort.trim();
    return { certYear, footerYear };
  }

  if (fullMatch) {
    const y1 = fullMatch[1];
    const y2 = fullMatch[2].slice(-2);
    return { certYear: `${y1}-${y2}`, footerYear: `${y1} – ${y2}` };
  }

  if (shortMatch) {
    return { certYear: `${shortMatch[1]}-${shortMatch[2]}`, footerYear: `${shortMatch[1]} – ${shortMatch[2]}` };
  }

  return { certYear: base, footerYear: base };
}

/**
 * Computes normalized proportional column widths for tables when col_widths is omitted.
 *
 * @param {string[]} headers
 * @param {Array<Array<string | Array<{ text: string }>>>} rows
 * @param {number[] | undefined} explicitWidths
 * @returns {string[]} LaTeX width specs like "0.18\\textwidth"
 */
function computeTableColumns(headers, rows, explicitWidths) {
  const n = headers.length;
  const usableFraction = Math.max(0.65, 0.98 - n * 0.023);

  let weights;
  if (Array.isArray(explicitWidths) && explicitWidths.length === n) {
    weights = explicitWidths.map((w) => Number(w));
  } else {
    weights = headers.map((hdr, colIdx) => {
      let maxLen = String(hdr || '').length;
      for (const row of rows) {
        const cellLen = richTextToPlainString(row[colIdx]).length;
        if (cellLen > maxLen) maxLen = cellLen;
      }
      return Math.max(4, Math.sqrt(maxLen) * 2.2);
    });
  }

  const total = weights.reduce((a, b) => a + b, 0) || 1;
  return weights.map((w) => {
    const frac = Math.max(0.06, (w / total) * usableFraction);
    return `${frac.toFixed(4)}\\textwidth`;
  });
}

/**
 * Normalizes university & college metadata and builds the template context.
 *
 * @param {object} data Validated report data
 * @param {{ baseDir?: string, imageMap?: Map<string, string>, watermark?: boolean | string }} [options]
 * @returns {object}
 */
function buildTemplateContext(data, options = {}) {
  const baseDir = options.baseDir ? path.resolve(options.baseDir) : process.cwd();
  const imageMap = options.imageMap || null;

  const resolveImageRef = (rawPath) => {
    const abs = path.isAbsolute(rawPath) ? rawPath : path.resolve(baseDir, rawPath);
    if (imageMap && imageMap.has(abs)) {
      return imageMap.get(abs);
    }
    return abs.replace(/\\/g, '/');
  };

  const rawUni = data.meta.university;
  const university =
    typeof rawUni === 'string'
      ? {
          name: rawUni,
          location: '',
          pincode: '',
          locationLine: '',
          inlineName: rawUni,
        }
      : {
          name: rawUni.name,
          location: rawUni.location || '',
          pincode: rawUni.pincode || '',
          locationLine: [rawUni.location, rawUni.pincode].filter(Boolean).join(', '),
          inlineName:
            rawUni.inline_name ||
            [rawUni.name.replace(/,+$/, ''), rawUni.location].filter(Boolean).join(', '),
        };

  const rawCollege = data.meta.college;
  const college =
    typeof rawCollege === 'string'
      ? {
          society: '',
          name: rawCollege,
          declarationName: rawCollege,
          shortName: rawCollege,
          location: '',
        }
      : {
          society: rawCollege.society || '',
          name: rawCollege.name,
          declarationName: rawCollege.declaration_name || rawCollege.name,
          shortName: rawCollege.short_name || rawCollege.name,
          location: rawCollege.location || '',
        };

  const dept = data.meta.department;
  const deptHeading = (data.meta.department_heading || `DEPARTMENT OF ${dept}`).toUpperCase();
  const deptShort = data.meta.department_short || `Dept of ${dept}`;
  const { certYear, footerYear } = deriveAcademicYears(
    data.meta.academic_year,
    data.meta.academic_year_short
  );

  const reportType = data.meta.report_type || 'Mini-Project Report';
  const reportWorkPhrase = reportType.replace(/\s+Report$/i, ' work');
  const reportTitlePhrase = reportType.replace(/\s+Report$/i, ' title');

  const team = data.team.map((member) => {
    const fullName = member.salutation
      ? `${member.salutation.trim()} ${member.name.trim()}`
      : member.name.trim();
    return {
      fullName,
      usn: member.usn.trim(),
    };
  });

  const guide = {
    name: data.guide.name.trim(),
    coverName: (data.guide.cover_name || data.guide.name).trim(),
    designation: data.guide.designation.trim(),
    coverDesignation: (data.guide.cover_designation || data.guide.designation).trim(),
    department: (data.guide.department || dept).trim(),
    pronoun: data.guide.pronoun || 'his',
  };

  const hod = {
    name: data.hod.name.trim(),
    designation: (data.hod.designation || 'Head of the Department').trim(),
    pronoun: data.hod.pronoun || 'his',
  };

  const coordinator = {
    name: (
      data.coordinator?.name ||
      data.meta?.internship?.internship_coordinator ||
      'Prof. Project Coordinator'
    ).trim(),
    designation: (data.coordinator?.designation || 'Project Coordinator').trim(),
    pronoun: data.coordinator?.pronoun || 'her',
  };

  const principal = {
    name: data.principal.name.trim(),
    designation: (data.principal.designation || 'Principal').trim(),
    pronoun: data.principal.pronoun || 'his',
  };

  const chapters = data.chapters.map((ch, chIdx) => {
    const displayTitle = ch.title.trim().toUpperCase();
    const tocTitle = (ch.toc_title || toTitleCase(ch.title)).trim();
    let secNum = 0;
    const tocSections = [];

    const blocks = (ch.blocks || []).map((blk) => {
      if (blk.type === 'heading') {
        const level = blk.level || 1;
        const numbered = blk.numbered !== false ? 1 : 0;
        const text = blk.text.trim();
        if (level === 1 && numbered === 1) {
          secNum += 1;
          tocSections.push({ number: `${chIdx + 1}.${secNum}`, text });
        }
        return {
          type: 'heading',
          level,
          text,
          numbered,
        };
      }
      if (blk.type === 'paragraph') {
        return {
          type: 'paragraph',
          paragraphs: normalizeRichParagraphs(blk.text),
        };
      }
      if (blk.type === 'list') {
        return {
          type: 'list',
          style: blk.style || 'bullet',
          items: blk.items.map((item) => {
            if (typeof item === 'string' || Array.isArray(item)) {
              return { heading: '', text: item };
            }
            return {
              heading: (item.heading || '').trim(),
              text: item.text,
            };
          }),
        };
      }
      if (blk.type === 'table') {
        return {
          type: 'table',
          caption: (blk.caption || '').trim(),
          headers: blk.headers.map((h) => String(h).trim()),
          rows: blk.rows,
          colSpecs: computeTableColumns(blk.headers, blk.rows, blk.col_widths),
        };
      }
      if (blk.type === 'figure') {
        return {
          type: 'figure',
          path: resolveImageRef(blk.path),
          caption: blk.caption.trim(),
          maxWidth: blk.width ? `${blk.width}\\textwidth` : '\\ReportFigureMaxWidth',
          maxHeight: blk.max_height ? `${blk.max_height}\\textheight` : '\\ReportFigureMaxHeight',
        };
      }
      if (blk.type === 'summary') {
        return {
          type: 'summary',
          title: (blk.title || 'Summary:').trim(),
          paragraphs: normalizeRichParagraphs(blk.text),
        };
      }
      return blk;
    });

    return {
      chapterNumber: chIdx + 1,
      title: displayTitle,
      tocTitle,
      tocSections,
      isAppendix: Boolean(ch.is_appendix) || /^appendix(\s|$)/i.test(ch.title.trim()),
      blocks,
    };
  });

  const regularChapters = chapters.filter((c) => !c.isAppendix);
  const appendixChapters = chapters
    .filter((c) => c.isAppendix)
    .map((app, appIdx) => {
      const letter = String.fromCharCode(65 + (appIdx % 26));
      const cleanSub = app.title.replace(/^APPENDIX\s*[A-Z0-9]*\s*[:\-–—]?\s*/i, '').trim();
      return {
        ...app,
        appendixLabel: `APPENDIX ${letter}`,
        appendixSubtitle: cleanSub || app.title,
      };
    });

  const rawInternship = data.meta?.internship || {};
  const internship = {
    organization: (rawInternship.organization || 'Partner Organization').trim(),
    industrySupervisor: (rawInternship.industry_supervisor || 'Industry Supervisor').trim(),
    industrySupervisorRole: (rawInternship.industry_supervisor_role || 'Program Coordinator').trim(),
    internshipCoordinator: (rawInternship.internship_coordinator || hod.name).trim(),
    certificateDate: String(rawInternship.certificate_date || '').trim(),
    universityAddress: (
      rawInternship.university_address ||
      'Jnana Sangama, Machhe, Belagavi 590018'
    ).trim(),
  };

  const references = (data.references || []).map((ref) => parseReferenceParts(ref));
  const acknowledgementParagraphs = Array.isArray(data.acknowledgement_paragraphs)
    ? normalizeRichParagraphs(data.acknowledgement_paragraphs)
    : [];
  const declarationText = data.declaration_text || null;

  let watermarkText = '';
  if (options.watermark === true) {
    watermarkText = 'PREVIEW — NOT FOR SUBMISSION';
  } else if (typeof options.watermark === 'string' && options.watermark.trim().length > 0) {
    watermarkText = options.watermark.trim();
  }

  return {
    meta: {
      title: data.meta.title.trim(),
      shortTitle: data.meta.short_title.trim(),
      shortTitleUpper: data.meta.short_title.trim().toUpperCase(),
      reportType,
      reportWorkPhrase,
      reportTitlePhrase,
      department: dept.trim(),
      deptHeading,
      deptShort,
      academicYear: data.meta.academic_year.trim(),
      certYear,
      footerYear,
      semester: (data.meta.semester || 'V').trim(),
      degree: data.meta.degree.trim(),
      degreeShort: (data.meta.degree_short || 'B.E').trim(),
      university,
      college,
      logos: {
        university: resolveImageRef(data.meta.logos.university),
        college: resolveImageRef(data.meta.logos.college),
      },
      tocReferenceTitle: (data.meta.toc_reference_title || 'References').trim(),
      internship,
    },
    team,
    guide,
    hod,
    coordinator,
    principal,
    acknowledgementParagraphs,
    acknowledgementExtra: normalizeRichParagraphs(data.acknowledgement_extra || []),
    declarationText,
    abstractParagraphs: normalizeRichParagraphs(data.abstract),
    chapters,
    regularChapters,
    appendixChapters,
    references,
    watermarkText,
  };
}

/**
 * Renders the LaTeX report source from validated JSON using Nunjucks with
 * custom delimiters (<% %>, << >>, <# #>) so LaTeX braces never conflict.
 *
 * @param {object} data
 * @param {string} templateDir
 * @param {{ baseDir?: string, imageMap?: Map<string, string>, themePath?: string, watermark?: boolean | string }} [options]
 * @returns {string}
 */
function renderReportTex(data, templateDir, options = {}) {
  const env = new nunjucks.Environment(
    new nunjucks.FileSystemLoader(templateDir, { noCache: true }),
    {
      autoescape: false,
      throwOnUndefined: true,
      trimBlocks: true,
      lstripBlocks: true,
      tags: {
        blockStart: '<%',
        blockEnd: '%>',
        variableStart: '<<',
        variableEnd: '>>',
        commentStart: '<#',
        commentEnd: '#>',
      },
    }
  );

  env.addFilter('escapeLatex', (val) => escapeLatex(val));
  env.addFilter('richLatex', (val) => renderRichTextToLatex(val));
  env.addFilter('escapeLatexMultiline', (val) => escapeLatex(val, { preserveLineBreaks: true }));
  env.addFilter('escapeLatexUrl', (val) => escapeLatexUrl(val));
  env.addFilter('upper', (val) => String(val ?? '').toUpperCase());

  const context = buildTemplateContext(data, options);
  context.themePath = (options.themePath || path.join(templateDir, 'theme.tex')).replace(/\\/g, '/');

  return env.render('report.tex.njk', context);
}

module.exports = {
  renderReportTex,
  buildTemplateContext,
  computeTableColumns,
  deriveAcademicYears,
  toTitleCase,
};
