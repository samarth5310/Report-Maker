# Deployment, Staging & Operations Guide

Recommended production topology:
- **Next.js App (`web/`)**: Deployed on **Vercel**
- **Render Service (`render-service/` + `engine/`)**: Deployed as a hardened Docker container on **Railway**, **Render**, or **Fly.io**
- **Database, Auth & Private Storage**: Hosted **Supabase**

---

## 1. Full Environment Variable Reference

### Next.js App (`web` / Vercel)

| Variable | Required | Default | Purpose |
| :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | — | Hosted Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | — | Supabase public `anon` JWT key |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes (Admin/Cron) | — | Server-only key for `/admin` and `/api/cron/cleanup` |
| `RENDER_SERVICE_URL` | Yes | `http://127.0.0.1:4000` | Private/internal URL to the render worker |
| `RENDER_SERVICE_TOKEN` | Yes | — | Shared Bearer secret matching `render-service` |
| `RENDER_SERVICE_INTERNAL_ONLY` | Recommended | `false` | When `true`, sends base64 `inlineImages` so render container needs no internet |
| `RATE_LIMIT_PREVIEWS_PER_HOUR` | No | `10` | Per-user sliding window preview limit |
| `RATE_LIMIT_EXPORTS_PER_DAY` | No | `5` | Per-user 24h clean export download limit |
| `MAX_REPORTS_PER_USER` | No | `20` | Max saved reports per user |
| `MAX_IMAGES_PER_REPORT` | No | `40` | Max uploaded images per report |
| `REQUIRE_EMAIL_VERIFIED_FOR_EXPORT` | No | `false` | Set `true` to require verified email before first clean export |
| `IP_RATE_LIMIT_WINDOW_MS` | No | `60000` | Per-IP rate limiter window (ms) |
| `IP_RENDER_RATE_MAX` | No | `25` | Max preview/export requests per IP per window |
| `IP_UPLOAD_RATE_MAX` | No | `40` | Max upload requests per IP per window |
| `IP_FEEDBACK_RATE_MAX` | No | `10` | Max feedback submissions per IP per window |
| `CRON_SECRET` | Yes (Cron) | — | Bearer secret verified by `/api/cron/cleanup` |
| `PDF_RETENTION_DAYS` | No | `30` | Cleanup cutoff age for cached clean PDFs |
| `ORPHAN_ASSET_HOURS` | No | `24` | Cleanup cutoff age for unreferenced uploaded images |
| `NEXT_PUBLIC_SENTRY_DSN` / `SENTRY_DSN` | No | — | Optional Sentry DSN (PII/report text scrubbed in `beforeSend`) |

### Render Service (`render-service` Docker Container)

| Variable | Required | Default | Purpose |
| :--- | :--- | :--- | :--- |
| `PORT` | No | `4000` | Listen port |
| `ENGINE_DIR` | No | `/app/engine` | Path to copied LaTeX engine |
| `RENDER_SERVICE_TOKEN` | Yes | — | Shared Bearer secret checked on `POST /render` |
| `ALLOWED_ORIGINS` / `APP_ORIGIN` | Yes | `http://localhost:3000` | Exact allowed CORS origins |
| `RENDER_CONCURRENCY` | No | `2` | Max concurrent XeLaTeX processes |
| `RENDER_MAX_QUEUE` | No | `20` | Queue depth before returning `503 QUEUE_FULL` |
| `XELATEX_TIMEOUT_MS` | No | `30000` | Hard wall-clock limit per compile pass |
| `RENDER_TIMEOUT_MS` | No | `35000` | Total job timeout including wait/staging |
| `RENDER_IP_RATE_MAX` | No | `60` | Per-IP request cap on `/render` |
| `RENDER_SENTRY_DSN` | No | — | Optional Sentry DSN for worker errors |

---

## 2. Step-by-Step Production Setup

### Step A: Hosted Supabase Setup
1. Create a production Supabase project.
2. Run migrations `001_initial_schema.sql` through `004_generated_pdfs_bucket.sql` in order via Supabase SQL Editor (or `supabase db push`).
3. Configure **Authentication → URL Configuration**:
   - **Site URL**: `https://your-app.vercel.app`
   - **Redirect URLs**: `https://your-app.vercel.app/auth/callback`
4. Enable **Email** (recommend enabling **Confirm email** + setting `REQUIRE_EMAIL_VERIFIED_FOR_EXPORT=true`) and optionally **Google** OAuth.
5. Promote your administrator account in SQL Editor:
   ```sql
   update public.user_profiles
   set role = 'admin'
   where email = 'admin@yourcollege.edu';
   ```

### Step B: Render Service Deployment (Railway / Render / Fly.io)
1. Deploy from **repository root** (`.` context) using `render-service/Dockerfile`:
   - In Render: choose **Docker** runtime, **Docker Build Context Directory**: `.`, **Dockerfile Path**: `render-service/Dockerfile`.
   - In Fly.io / Railway: build from repo root pointing to `render-service/Dockerfile`, set health check path `/health`.
2. Set `RENDER_SERVICE_TOKEN`, `ALLOWED_ORIGINS=https://your-app.vercel.app`, `RENDER_CONCURRENCY=2`, and container limits (`>= 1 GB RAM`, `1-2 vCPU`).
3. Prefer private networking between Vercel/app and the worker (or keep public ingress strictly locked by `RENDER_SERVICE_TOKEN` + IP/origin controls). On self-hosted Docker/Compose (`docker-compose.yml`), `render_internal` has `internal: true` (zero external network access), `read_only: true`, non-root `USER appuser`, and `/tmp` tmpfs.

### Step C: Next.js Web Deployment (Vercel)
1. Import repository in Vercel with **Root Directory** set to `web`.
2. Add all `web` environment variables above (`NEXT_PUBLIC_*`, `SUPABASE_SERVICE_ROLE_KEY`, `RENDER_SERVICE_URL`, `RENDER_SERVICE_TOKEN`, `CRON_SECRET`).
3. `web/vercel.json` automatically schedules `/api/cron/cleanup` daily at `03:00 UTC` (Vercel automatically sends `Authorization: Bearer $CRON_SECRET` when `CRON_SECRET` is configured).
4. Set **Include source files outside Root Directory in Build Step** enabled if importing shared files, or keep `web/` standalone. Deploy `main`.

---

## 3. Staging Environment Setup

Maintain strict blast-radius isolation by mirroring production in a `staging` lane:
1. Create a second Supabase project (`vtu-report-staging`) and apply `001..004` migrations.
2. Deploy a staging `render-service` instance (`RENDER_CONCURRENCY=1`) pointing `ALLOWED_ORIGINS` to your Vercel Preview URL.
3. In Vercel Project Settings → Environment Variables, assign **Preview** scope to `vtu-report-staging` keys + staging render service URL.
4. Run the full E2E verification script against staging before merging `staging` → `main`:
   ```bash
   E2E_BASE_URL=https://staging-vtu-report.vercel.app \
   NEXT_PUBLIC_SUPABASE_URL=https://STAGING_REF.supabase.co \
   NEXT_PUBLIC_SUPABASE_ANON_KEY=... \
   SUPABASE_SERVICE_ROLE_KEY=... \
   node --test tests/e2e/fullFlow.test.mjs
   ```

---

## 4. Final Launch Checklist

- [ ] Migrations `001_initial_schema.sql`, `002_storage_bucket.sql`, `003_phase3_hardening.sql`, and `004_generated_pdfs_bucket.sql` applied on Supabase prod.
- [ ] `report-assets` and `generated-pdfs` buckets verified `public = false` with owner-only RLS policies (`rlsAudit.test.ts` green against staging/prod).
- [ ] Postgres credentials rotated if ever shared; `SUPABASE_SERVICE_ROLE_KEY` and `CRON_SECRET` stored exclusively in server env.
- [ ] Email confirmation + `REQUIRE_EMAIL_VERIFIED_FOR_EXPORT=true` enabled on prod Supabase.
- [ ] At least one admin promoted in `user_profiles` (`role = 'admin'`) and verified `/admin` loads daily metrics.
- [ ] Render worker running as non-root `appuser`, read-only filesystem except temp dir, `-no-shell-escape`, concurrency & 30s timeout enabled, `/health` green.
- [ ] Sentry DSNs set (`SENTRY_DSN`, `RENDER_SENTRY_DSN`); confirm `scrubSentryEvent` omits PII/report payloads.
- [ ] GitHub Actions CI green (`lint`, `tsc --noEmit`, `escapeLatex` nasty tests, schema validation, visual regression across all templates, `render-service` API tests, and Next.js build).
- [ ] End-to-end test (`tests/e2e/fullFlow.test.mjs`) verified clean PDF opens & caches accurately on staging.
