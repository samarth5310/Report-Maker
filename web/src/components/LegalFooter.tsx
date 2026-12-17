import Link from 'next/link';

export default function LegalFooter() {
  return (
    <footer className="mt-10 border-t border-slate-200 bg-white/80 py-6 text-xs text-slate-500">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 sm:flex-row sm:px-6">
        <p className="text-center sm:text-left">
          Disclaimer: VTU Report Studio formats your own submitted text and images. You are
          responsible for report content and confirming format compliance with your department.
        </p>
        <div className="flex shrink-0 items-center gap-4 font-medium text-slate-600">
          <Link href="/terms" className="hover:text-brand-700 hover:underline">
            Terms of Service
          </Link>
          <Link href="/privacy" className="hover:text-brand-700 hover:underline">
            Privacy Policy
          </Link>
        </div>
      </div>
    </footer>
  );
}
