# Adding a New Report Template

Every report layout lives inside `engine/templates/<templateId>/` and keeps styling (colors, borders, fonts, spacing, headers/footers) cleanly isolated in `theme.tex`.

Default template: `bgmit-mini-project-v1` (with backwards-compatible alias `bgmit-vtu`).

---

## Step 1: Create the Template Directory

Create a lowercase alphanumeric/hyphenated folder under `engine/templates/<templateId>/` (e.g., `engine/templates/rvce-project-v1/`):

```text
engine/templates/<templateId>/
├── manifest.json       # Human-readable metadata displayed in the UI selector
├── theme.tex           # Colors, geometry/margins, font macros, borders, headers/footers
├── report.tex.njk      # Nunjucks LaTeX document template (custom delimiters << >> <% %>)
└── sample.json         # Representative fixture used for visual regression testing
```

Start by copying an existing template:

```bash
cp -r engine/templates/bgmit-mini-project-v1 engine/templates/<templateId>
```

---

## Step 2: Customize `manifest.json`

Update `engine/templates/<templateId>/manifest.json`:

```json
{
  "id": "rvce-project-v1",
  "name": "RVCE — B.E. Major Project (v1)",
  "description": "Custom cover borders, institutional header typography, and department branding.",
  "defaultReportType": "Major Project",
  "version": "1.0.0"
}
```

---

## Step 3: Customize `theme.tex`

Keep all visual styling isolated in `theme.tex`:
- **Margins & Geometry**: `\usepackage[a4paper, top=..., bottom=..., left=..., right=...]{geometry}`
- **Colors**: `\definecolor{CoverHeadingColor}{HTML}{...}`, `DeptColor`, `TitleColor`, etc.
- **Cover Border**: `\DrawReportPageBorder`
- **Watermark**: Preserve `\DrawReportWatermark{#1}` so draft previews continue stamping every page cleanly.
- **Image Sizing**: Preserve `\ReportIncludeImage` so tall or wide images never overflow margins.
- **Rupee Fallback**: Preserve `\textrupee` fallback logic for cross-platform Windows/Docker TeX compatibility.

---

## Step 4: Schema Extensions (If Adding New Fields)

If the new college template requires additional optional fields (for example, `meta.guide_room` or `meta.batch_code`):

1. Add the optional property under `properties.meta.properties` (never break `required` for existing templates) in `engine/report.schema.json`.
2. In `report.tex.njk`, interpolate every new string strictly through `| escapeLatex`, `| escapeLatexMultiline`, `| escapeLatexUrl`, or `| richLatex`, and keep `% @FIELD:<path>|STEP:<n>` markers above the block.
3. Update `web/src/types/report.ts` and `web/src/lib/reportBuilder.ts` (`WizardState`, `AVAILABLE_TEMPLATES`, and `buildReportJson`) and expose optional UI inputs in Step 1 (`web/src/components/wizard/StepsFrontMatter.tsx`).

---

## Step 5: Add `sample.json` & Generate Visual Baselines

Put a self-contained sample payload at `engine/templates/<templateId>/sample.json` with `"template": "<templateId>"`, referencing sample images under `assets/sample/...`.

Generate per-page reference PNG snapshots:

```bash
cd engine
npm run visual:update <templateId>
```

This renders `sample.json` with `xelatex -no-shell-escape` and stores 96 DPI PNGs under `engine/test/baselines/<templateId>/page-001.png`.

---

## Step 6: Verify Unit, Security & Visual Regression Tests

Run the full engine suite to confirm:
- No unescaped template interpolations exist (`test/renderTex.test.js`)
- Schema validation passes (`test/validate.test.js`)
- Rendered pages match reference baselines within `VISUAL_DIFF_THRESHOLD` (`test/visualRegression.test.js`)

```bash
cd engine
REQUIRE_VISUAL_REGRESSION=1 npm test
```

Commit `engine/templates/<templateId>/`, `engine/test/baselines/<templateId>/`, and any UI updates together so CI verifies the new template automatically.
