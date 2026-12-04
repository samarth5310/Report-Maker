# VTU College Project Report Engine

A deterministic Node.js + Nunjucks + XeLaTeX report engine that validates structured project JSON against `report.schema.json` and generates print-ready VTU / BGMIT Mudhol academic project reports in PDF format.

## Features

- **Exact VTU / BGMIT Academic Layout**:
  1. Cover page (A4, triple-line page border, VTU + college logos/headings, purple quoted title, team Name/USN table up to 6 members, guide block).
  2. Certificate page (triple-line border, highlighted project/team/degree/department/university fields, Guide & HOD signatures).
  3. Acknowledgement page (auto-filled from guide, HOD, principal + optional `acknowledgement_extra` paragraphs).
  4. Declaration page (team members + signature lines).
  5. Table of Contents & List of Figures (automatic page numbers and dot leaders via two-pass XeLaTeX).
  6. Abstract page.
  7. Chapters (starts on new page with centered bold `Chapter N` + uppercase title, sections/subsections `4.1`, `4.2`, paragraphs, bullet/numbered lists, `longtable` tables, auto-numbered PNG/JPG figures `Fig X.Y` resetting per chapter, optional `Summary` blocks).
  8. Numbered References page with auto-formatted URLs.
- **Typography & Theme Isolation**:
  - Uses **Tinos** (metric-compatible with Times New Roman), 12pt body, justified text, Word-equivalent 1.5 line spacing, and 1-inch (25.4 mm) A4 margins.
  - All colors, margins, font sizes, borders, and headers/footers live in `templates/bgmit-vtu/theme.tex` so new college templates can be added under `templates/<id>/`.
- **Hardened Against LaTeX Injection & Overflow**:
  - `escapeLatex()` escapes `& % $ # _ { } ~ ^ \ < >` and Unicode (`₹`, `–`, `—`, `‘`, `’`, `“`, `”`, non-breaking hyphens, zero-width spaces).
  - Runs `xelatex -no-shell-escape -interaction=nonstopmode` twice with a 30s timeout per pass in an isolated temp directory.
  - Scales oversized or tall images proportionally to fit `\textwidth` and max height, wraps long titles/captions/table cells, and supports up to 6 team members.

## Project Structure

```text
.
├── generate.js                     # CLI entry point: node generate.js <in.json> <out.pdf>
├── package.json
├── report.schema.json              # JSON Schema for report input
├── sample.json                     # Full DISHLYST Mini-Project sample data
├── Dockerfile                      # Debian + texlive-xetex + fonts-croscore (Tinos) + Node 22
├── assets/
│   └── sample/                     # Logos, flowchart, and application screenshots
├── scripts/
│   ├── render-sample.js            # Renders sample.json -> out.pdf
│   └── render-sample.sh            # Shell helper for Linux/Docker
├── src/
│   ├── escapeLatex.js              # LaTeX + Unicode escaping & reference URL splitting
│   ├── validate.js                 # Ajv schema validator + image/table semantic checks
│   ├── renderTex.js                # Nunjucks renderer with <% %> / << >> / <# #> delimiters
│   └── compilePdf.js               # Asset staging + 2-pass XeLaTeX runner (30s timeout)
├── templates/
│   └── bgmit-vtu/
│       ├── theme.tex               # All visual theme settings (colors, margins, fonts, rules)
│       └── report.tex.njk          # Report LaTeX template
└── test/
    ├── escapeLatex.test.js
    ├── validate.test.js
    └── renderTex.test.js
```

## Prerequisites

- **Node.js** 18+ (tested on Node 22)
- **XeLaTeX** (`xelatex`) with packages: `fontspec`, `xcolor`, `graphicx`, `tikz`, `eso-pic`, `setspace`, `fancyhdr`, `tocloft`, `caption`, `enumitem`, `array`, `longtable`, `tabularx`, `ragged2e`, `needspace`, `hyperref`
- **Tinos** font (`fonts-croscore` on Debian/Ubuntu, or `tlmgr install tinos` in TeX Live / TinyTeX)

## Local Setup & Usage

```bash
npm install
npm test
node generate.js sample.json out.pdf
```

Or use the convenience script:

```bash
npm run render:sample
```

Optional CLI flags:

```bash
node generate.js sample.json out.pdf --template bgmit-vtu --keep-tex ./build-tex
```

## Docker Usage (Recommended Zero-Setup Environment)

Build the image (includes `texlive-xetex`, `fonts-croscore` Tinos font, and Node.js 22):

```bash
docker build -t vtu-report-engine .
```

Generate `out.pdf` from `sample.json`:

```bash
docker run --rm -v "$(pwd)":/app vtu-report-engine sample.json out.pdf
```

Run tests inside the container:

```bash
docker run --rm --entrypoint npm vtu-report-engine test
```

## Adding Another College Template

1. Copy `templates/bgmit-vtu/` to `templates/<college-id>/` (lowercase letters, digits, hyphens).
2. Customize colors, margins, font sizes, borders, and headers/footers in `templates/<college-id>/theme.tex` (and `report.tex.njk` if structural changes are needed).
3. Set `"template": "<college-id>"` in `meta` or pass `--template <college-id>`.
