export type ReportStatus = 'draft' | 'paid';

export interface ReportEntitlements {
  plan: 'free' | 'pro' | string;
  can_export_unwatermarked: boolean;
  max_renders_per_hour: number;
  paid_at: string | null;
  payment_provider: string | null;
  payment_reference: string | null;
}

export interface InlineRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  font_size?: number;
}

export type RichText = InlineRun[];

export interface TeamMember {
  id: string;
  name: string;
  usn: string;
}

export interface PersonInfo {
  name: string;
  designation: string;
  department?: string;
  pronoun?: 'his' | 'her' | 'their' | string;
}

export interface UniversityInfo {
  name: string;
  location: string;
  pincode: string;
}

export interface CollegeInfo {
  society: string;
  name: string;
  short_name: string;
  location: string;
}

export type TextAlign = 'left' | 'center' | 'right' | 'justify';

export interface HeadingBlock {
  id: string;
  type: 'heading';
  level: 1 | 2 | 3;
  text: string;
  numbered: boolean;
  font_size?: number;
  align?: 'left' | 'center' | 'right';
  italic?: boolean;
  underline?: boolean;
}

export interface ParagraphBlock {
  id: string;
  type: 'paragraph';
  text: RichText;
  font_size?: number;
  align?: TextAlign;
}

export interface ListBlock {
  id: string;
  type: 'list';
  style: 'bullet' | 'numbered';
  items: RichText[];
  font_size?: number;
}

export interface TableBlock {
  id: string;
  type: 'table';
  caption: string;
  headers: string[];
  rows: RichText[][];
  font_size?: number;
}

export interface FigureBlock {
  id: string;
  type: 'figure';
  path: string; // e.g. 'asset://...' or 'bundled://fig-login.png'
  caption: string;
  originalName?: string;
}

export interface SummaryBlock {
  id: string;
  type: 'summary';
  text: RichText[];
  font_size?: number;
  align?: TextAlign;
}

export type ChapterBlock =
  | HeadingBlock
  | ParagraphBlock
  | ListBlock
  | TableBlock
  | FigureBlock
  | SummaryBlock;

export interface WizardChapter {
  id: string;
  title: string;
  toc_title?: string;
  is_appendix?: boolean;
  title_font_size?: number;
  blocks: ChapterBlock[];
}

export interface WizardReference {
  id: string;
  text: string;
  url: string;
}

export interface InternshipInfo {
  organization: string;
  industry_supervisor: string;
  industry_supervisor_role: string;
  internship_coordinator: string;
  certificate_date: string;
  university_address: string;
}

export interface WizardState {
  meta: {
    template: string;
    title: string;
    short_title: string;
    report_type: string;
    department: string;
    department_short: string;
    academic_year: string;
    semester: string;
    degree: string;
    university: UniversityInfo;
    college: CollegeInfo;
    logos: {
      university: string;
      college: string;
    };
    cover_font_size?: number;
    certificate_font_size?: number;
    border_width?: number;
    front_matter_date_mode?: 'none' | 'blank_line' | 'custom';
    front_matter_date?: string;
    internship?: InternshipInfo;
  };
  team: TeamMember[];
  guide: PersonInfo;
  coordinator?: {
    name: string;
    designation: string;
    pronoun?: string;
  };
  hod: {
    name: string;
    designation: string;
    pronoun: string;
  };
  principal: {
    name: string;
    designation: string;
    pronoun: string;
  };
  acknowledgement_custom_mode: boolean;
  acknowledgement_paragraphs: RichText[];
  acknowledgement_extra: string[];
  declaration_custom_mode: boolean;
  declaration_text: RichText;
  abstract: RichText[];
  chapters: WizardChapter[];
  references: WizardReference[];
}

export interface ReportRecord {
  id: string;
  user_id: string;
  title: string;
  template_id: string;
  status: ReportStatus;
  entitlements: ReportEntitlements;
  wizard_state: WizardState;
  last_rendered_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ValidationIssue {
  field: string;
  step: number;
  reason: string;
  severity: 'error' | 'warning';
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
}
