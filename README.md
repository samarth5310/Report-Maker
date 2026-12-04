# VTU Report Studio

Full-stack web application and LaTeX (XeLaTeX) rendering pipeline for generating formatted VTU / BGMIT Mudhol college project reports.

## Architecture

- [`engine/`](engine): Core Nunjucks + XeLaTeX report engine (`escapeLatex`, structured bold/italic rich text runs, selectable templates under `engine/templates/<id>/`, diagonal watermark, field-mapped errors, visual regression tests).
- [`render-service/`](render-service): Hardened Dockerized Node/Express service exposing `POST /render`, bounded concurrency queue with single infra retry, Sharp EXIF/metadata stripping, pixel bounds, CORS/IP limiting, non-root runtime user.
- [`web/`](web): Next.js App Router + TypeScript + Tailwind application with Supabase Auth, clean hash-cached PDF & Word (`.docx`) export, download credits & coupons (`/profile`), usage quotas (`10 previews/hr`, `20 reports/user`, `40 images/report`), `/admin` console, `/terms`, `/privacy`, and `"Report a formatting problem"` feedback modal.
- [`supabase/migrations/`](supabase/migrations): SQL migrations `001`–`004` (RLS policies, billing-field triggers, `user_profiles`, `generated_pdfs`, `downloads`, `feedback`, atomic limit RPCs, and private buckets `report-assets` + `generated-pdfs`).
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) & [`docs/ADD_TEMPLATE.md`](docs/ADD_TEMPLATE.md): Production deployment guide (Vercel + Railway/Render/Fly + Supabase), staging guide, template authoring guide, and launch checklist.
- [`.github/workflows/ci.yml`](.github/workflows/ci.yml): Automated CI running ESLint, TypeScript checks, escaping/schema tests, render API tests, and template visual regression checks.

## 1. Supabase Setup

1. Create a Supabase project (or run local Supabase CLI).
2. Execute the SQL migrations in order in the Supabase SQL Editor:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_storage_bucket.sql`
3. In **Authentication → Providers**, enable:
   - **Email** (email/password login)
   - **Google** (add redirect URL `http://localhost:3000/auth/callback` for local dev)

## 2. Environment Configuration

Copy the environment template and fill in your Supabase URL and Anon Key:

```bash
cp .env.example .env
cp web/.env.example web/.env.local
```

Key variables:
- `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`: Supabase project credentials
- `RENDER_SERVICE_URL`: `http://127.0.0.1:4000` (local) or `http://render-service:4000` (Docker Compose)
- `RENDER_SERVICE_TOKEN`: Shared bearer token required by `POST /render`

## 3. Running Locally

### Option A — Docker Compose (Recommended for XeLaTeX + App)

```bash
docker compose up --build
```

- Web app: `http://localhost:3000`
- Render service health: `http://localhost:4000/health`

### Option B — Single-Click Windows Launcher (`start-app.bat`)

Double-click [`start-app.bat`](start-app.bat) in the project root to start `render-service` (port `4000`), start `web` (port `3000`), and open `http://localhost:3000` in Brave automatically.

### Option C — Separate Node Processes (requires `xelatex` on PATH)

1. Install dependencies & start the render worker:
   ```bash
   cd render-service && npm install && npm start
   ```
2. Install dependencies & start Next.js in a second terminal:
   ```bash
   cd web && npm install && npm run build && npm start
   ```

## 4. Security & Phase 3 Payment Readiness

- **Private Storage & MIME Sniffing**: Images are resized/compressed on the client, verified server-side via PNG/JPEG file header magic bytes (`POST /api/upload`), stored in the private `report-assets` bucket, and passed to the render worker using short-lived 120s signed URLs.
- **No Raw LaTeX**: Editor fields accept plain text plus structured bold/italic spans (`InlineRun[]`) and pass everything through `escapeLatex()`.
- **Rate Limit**: `claim_render_job` enforces a sliding window limit of 10 previews/hour per user inside Postgres using per-user advisory locks.
- **Phase 3 Entitlements**: Every `reports` row carries `status` (`'draft' | 'paid'`) and `entitlements` JSONB (`can_export_unwatermarked`, `max_renders_per_hour`, etc.). Client updates cannot mutate `status` or `entitlements` (protected by `protect_report_billing_fields()` trigger); only `service_role` payment webhooks can unlock `/api/reports/[id]/export`.

## 5. Tests

```bash
# 1. Core LaTeX engine + escaping + schema + visual regression tests
cd engine && REQUIRE_VISUAL_REGRESSION=1 npm test

# 2. JSON builder, Phase 3 export/rate-limit/Sentry tests & RLS policy audit
cd web && npm run lint && npx tsc --noEmit && npm test

# 3. Express render API tests (Sharp metadata strip, queue retry, CORS, XeLaTeX PDF render)
cd render-service && npm test

# 4. End-to-End integration test against running stack (set E2E_BASE_URL & Supabase env)
node --test tests/e2e/fullFlow.test.mjs
```

## 6. Download Credits, Coupons & Profile

Clean (unwatermarked) PDF exports use a transactional credit balance (`user_profiles.download_credits`) backed by an append-only `credit_ledger`:

- **Free Signup Credit**: Every new account starts with `FREE_CREDITS=1` clean PDF download credit (watermarked previews remain free within the hourly rate limit).
- **Free Unchanged Re-downloads**: Re-downloading a clean PDF whose `revision_hash` matches an earlier completed download consumes **0** credits. Failed renders never deduct credits; deduction runs via the atomic `consume_download_credit` RPC (`FOR UPDATE` row lock) only after PDF upload succeeds.
- **Coupons (`/profile` & `/admin`)**: Admins can generate single or bulk CSV coupon codes (10+ characters) and adjust user credits with audit notes. Users redeem codes atomically through `POST /api/coupons/redeem` -> `redeem_coupon()` (`SECURITY DEFINER`, 10 attempts/hr/user and 20 attempts/hr/IP).
- **Profile Page (`/profile`)**: Edit account details (`full_name`, `college`, `department`, optional `usn`), view remaining/lifetime credits, redeem coupons, inspect masked redemption and download history, update password (email accounts), or permanently delete account and private storage objects.
