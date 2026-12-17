import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import LegalFooter from '@/components/LegalFooter';
import { FileText, ShieldCheck, Layers, Sparkles } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  let hasSession = false;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      hasSession = true;
    }
  } catch {
    // Missing env vars during static inspection — fall through to landing page
  }

  if (hasSession) {
    redirect('/dashboard');
  }

  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-50 to-slate-100">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-700 text-white">
            <FileText className="h-5 w-5" />
          </div>
          <span className="truncate text-base font-bold tracking-tight text-slate-900 sm:text-lg">
            VTU Report Studio
          </span>
        </div>
        <Link
          href="/login"
          className="shrink-0 rounded-lg bg-brand-700 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-brand-800"
        >
          Sign In
        </Link>
      </header>

      <section className="mx-auto max-w-5xl px-4 py-10 text-center sm:px-6 sm:py-16">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3.5 py-1 text-xs font-semibold text-brand-700 ring-1 ring-brand-100">
          <Sparkles className="h-3.5 w-3.5 shrink-0" />
          Exact VTU / BGMIT XeLaTeX Typesetting
        </span>
        <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
          Build formatted VTU project reports without writing LaTeX
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-base text-slate-600 sm:text-lg">
          Enter your project details, team USNs, chapters, tables, and figures in an
          autosaving 8-step wizard. Our XeLaTeX report engine automatically handles borders,
          certificates, TOC dot leaders, figure numbering, and Tinos typography.
        </p>

        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row sm:gap-4">
          <Link
            href="/login"
            className="w-full rounded-lg bg-brand-700 px-6 py-3 text-sm font-semibold text-white shadow hover:bg-brand-800 sm:w-auto"
          >
            Start Your Report
          </Link>
          <Link
            href="/dashboard"
            className="w-full rounded-lg border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 sm:w-auto"
          >
            Go to Dashboard
          </Link>
        </div>

        <div className="mt-12 grid gap-5 text-left sm:mt-16 sm:grid-cols-3 sm:gap-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <Layers className="h-6 w-6 text-brand-700" />
            <h2 className="mt-3 font-semibold text-slate-900">8-Step Structured Wizard</h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Drag-and-drop chapters, tables, lists, bold/italic paragraphs, and auto-numbered
              figures saved safely to Supabase every few seconds.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <FileText className="h-6 w-6 text-brand-700" />
            <h2 className="mt-3 font-semibold text-slate-900">Instant Watermarked Preview</h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Compile real 2-pass XeLaTeX PDFs in seconds with field-mapped error reporting
              and automatic cover/caption overflow checks.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <ShieldCheck className="h-6 w-6 text-brand-700" />
            <h2 className="mt-3 font-semibold text-slate-900">Strict Private Storage</h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Uploaded logos and screenshots are compressed client-side, verified by MIME
              magic bytes, and protected with row-level security.
            </p>
          </div>
        </div>
      </section>
      <LegalFooter />
    </main>
  );
}
