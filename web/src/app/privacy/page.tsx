import Link from 'next/link';

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      <Link href="/" className="text-sm font-medium text-brand-700 hover:underline">
        ← Back to VTU Report Studio
      </Link>
      <h1 className="mt-4 text-2xl font-extrabold text-slate-900 sm:text-3xl">Privacy Policy</h1>
      <p className="mt-2 text-sm text-slate-500">Last updated: November 29, 2026</p>

      <div className="mt-8 space-y-6 text-sm leading-6 text-slate-700">
        <section>
          <h2 className="text-base font-bold text-slate-900">1. Information We Store</h2>
          <p className="mt-1">
            We store your authentication account identifier/email (via Supabase Auth), the report
            drafts you explicitly save, uploaded images (re-encoded on the server to strip EXIF,
            camera, and GPS location metadata), generated clean PDFs, and operational render/download
            logs needed for rate limiting.
          </p>
        </section>

        <section>
          <h2 className="text-base font-bold text-slate-900">2. Private Access Control</h2>
          <p className="mt-1">
            All reports, uploaded images, and generated PDFs are isolated to your account using
            Postgres Row-Level Security and private storage buckets accessible only through
            short-lived signed URLs. We do not sell or share your report contents with third parties.
          </p>
        </section>

        <section>
          <h2 className="text-base font-bold text-slate-900">3. Error Logging &amp; Analytics</h2>
          <p className="mt-1">
            Diagnostic error logs (such as Sentry alerts for failed PDF compiles) capture technical
            error codes, template IDs, and internal field paths only. Report text, student USNs,
            auth tokens, and signed URLs are scrubbed before transmission.
          </p>
        </section>

        <section>
          <h2 className="text-base font-bold text-slate-900">4. Deletion</h2>
          <p className="mt-1">
            Deleting a report from your dashboard removes its stored draft data. Cached clean PDFs
            expire automatically after 30 days.
          </p>
        </section>
      </div>
    </main>
  );
}
