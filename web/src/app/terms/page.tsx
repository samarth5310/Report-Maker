import Link from 'next/link';

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      <Link href="/" className="text-sm font-medium text-brand-700 hover:underline">
        ← Back to VTU Report Studio
      </Link>
      <h1 className="mt-4 text-2xl font-extrabold text-slate-900 sm:text-3xl">Terms of Service</h1>
      <p className="mt-2 text-sm text-slate-500">Last updated: November 29, 2026</p>

      <div className="mt-8 space-y-6 text-sm leading-6 text-slate-700">
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
          <h2 className="font-bold">Academic Formatting &amp; Content Disclaimer</h2>
          <p className="mt-1">
            VTU Report Studio formats the content that you author and upload. You are solely
            responsible for the originality, accuracy, citations, and academic integrity of your
            project report, as well as confirming with your guide, HOD, or department that the
            selected template matches current institutional requirements.
          </p>
        </section>

        <section>
          <h2 className="text-base font-bold text-slate-900">1. Acceptable Use</h2>
          <p className="mt-1">
            You may only upload images (PNG/JPEG) and author text that you have the right to use.
            Automated scraping, attempts to abuse render concurrency or bypass rate limits, or
            uploading malicious payloads are prohibited and may result in account suspension.
          </p>
        </section>

        <section>
          <h2 className="text-base font-bold text-slate-900">2. Usage Limits &amp; Availability</h2>
          <p className="mt-1">
            During the free release, accounts are subject to fair-use quotas (including up to 20
            saved reports per user, 40 uploaded images per report, 10 watermarked previews per
            hour, and 5 clean PDF exports per day). We do not guarantee uninterrupted uptime and
            recommend keeping local backups of your exported PDFs.
          </p>
        </section>

        <section>
          <h2 className="text-base font-bold text-slate-900">3. Retention</h2>
          <p className="mt-1">
            Generated export PDFs stored in cloud cache are automatically deleted after 30 days.
            Orphaned unused images are automatically removed after 24 hours. You may delete any
            report at any time from your dashboard.
          </p>
        </section>
      </div>
    </main>
  );
}
