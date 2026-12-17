'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import LegalFooter from '@/components/LegalFooter';
import type { ReportRecord } from '@/types/report';
import {
  Copy,
  CreditCard,
  FilePlus2,
  FileText,
  Loader2,
  LogOut,
  Shield,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';

interface Props {
  initialReports: ReportRecord[];
  userEmail: string;
  isAdmin?: boolean;
  maxReports?: number;
  downloadCredits?: number;
}

export default function DashboardClient({
  initialReports,
  userEmail,
  isAdmin = false,
  maxReports = 20,
  downloadCredits = 0,
}: Props) {
  const router = useRouter();
  const [reports, setReports] = useState<ReportRecord[]>(initialReports);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState<'blank' | 'sample' | 'internship' | 'final-year-phase2' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Silently wake up free-tier PDF render service when opening the dashboard
    fetch('/api/health').catch(() => {});
  }, []);

  async function handleCreate(kind: 'blank' | 'sample' | 'internship' | 'final-year-phase2') {
    setCreating(kind);
    setError(null);
    try {
      const resp = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind }),
      });
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok || !body.report) {
        throw new Error(body.message || 'Could not create report.');
      }
      router.push(`/reports/${body.report.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create report.');
      setCreating(null);
    }
  }

  async function handleDuplicate(report: ReportRecord) {
    setBusyId(report.id);
    setError(null);
    try {
      const resp = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'duplicate', sourceReportId: report.id }),
      });
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok || !body.report) {
        throw new Error(body.message || 'Duplicate failed.');
      }
      setReports((prev) => [body.report as ReportRecord, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not duplicate report.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string, title: string) {
    if (!window.confirm(`Delete "${title}" permanently? Uploaded report images remain isolated.`)) {
      return;
    }
    setBusyId(id);
    setError(null);
    try {
      const supabase = createClient();
      const { error: delErr } = await supabase.from('reports').delete().eq('id', id);
      if (delErr) throw delErr;
      setReports((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete report.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  }

  const atLimit = reports.length >= maxReports;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4">
          <Link href="/dashboard" className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-700 text-white">
              <FileText className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-base font-bold text-slate-900">VTU Report Studio</p>
              <p className="max-w-[200px] truncate text-xs text-slate-500 sm:max-w-xs">{userEmail}</p>
            </div>
          </Link>

          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            <Link
              href="/profile"
              className="inline-flex items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1.5 text-xs font-semibold text-brand-800 hover:bg-brand-100 sm:px-3"
            >
              <CreditCard className="h-3.5 w-3.5" />
              {downloadCredits} credits
            </Link>
            <Link
              href="/profile"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:px-3 sm:text-sm"
            >
              <User className="h-4 w-4" />
              Profile
            </Link>
            {isAdmin && (
              <Link
                href="/admin"
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 sm:px-3 sm:text-sm"
              >
                <Shield className="h-4 w-4" />
                Admin
              </Link>
            )}
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:px-3 sm:text-sm"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:flex-wrap sm:items-center">
          <div>
            <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Your Project Reports</h1>
            <p className="mt-1 text-sm text-slate-600">
              {reports.length} / {maxReports} reports used · Private Supabase RLS storage
            </p>
          </div>
          <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:gap-2.5">
            <button
              type="button"
              disabled={creating !== null || atLimit}
              onClick={() => handleCreate('final-year-phase2')}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-purple-200 bg-purple-50 px-4 py-2.5 text-sm font-medium text-purple-800 hover:bg-purple-100 disabled:opacity-50 sm:w-auto sm:py-2"
            >
              {creating === 'final-year-phase2' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              Final Year Phase-2 (2 Credits)
            </button>
            <button
              type="button"
              disabled={creating !== null || atLimit}
              onClick={() => handleCreate('internship')}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 sm:w-auto sm:py-2"
            >
              {creating === 'internship' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileText className="h-4 w-4" />
              )}
              Internship Template 2026
            </button>
            <button
              type="button"
              disabled={creating !== null || atLimit}
              onClick={() => handleCreate('sample')}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm font-medium text-brand-700 hover:bg-brand-100 disabled:opacity-50 sm:w-auto sm:py-2"
            >
              {creating === 'sample' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              New from Sample
            </button>
            <button
              type="button"
              disabled={creating !== null || atLimit}
              onClick={() => handleCreate('blank')}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-800 disabled:opacity-50 sm:w-auto sm:py-2"
            >
              {creating === 'blank' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FilePlus2 className="h-4 w-4" />
              )}
              New Report
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {reports.length === 0 ? (
          <div className="mt-8 rounded-2xl border-2 border-dashed border-slate-300 bg-white p-8 text-center sm:mt-10 sm:p-12">
            <FileText className="mx-auto h-10 w-10 text-slate-400" />
            <h2 className="mt-3 text-lg font-semibold text-slate-900">No reports yet</h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
              Create a blank VTU report or start from the pre-filled DISHLYST sample to preview and
              export immediately.
            </p>
          </div>
        ) : (
          <div className="mt-6 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            {/* Mobile Card List */}
            <div className="divide-y divide-slate-200 md:hidden">
              {reports.map((rep) => (
                <div key={rep.id} className="space-y-3 p-4">
                  <div>
                    <Link
                      href={`/reports/${rep.id}`}
                      className="block break-words text-sm font-semibold text-slate-900 hover:text-brand-700"
                    >
                      {rep.title}
                    </Link>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
                        {rep.template_id || 'bgmit-mini-project-v1'}
                      </span>
                      <span suppressHydrationWarning>
                        Updated {new Date(rep.updated_at).toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/reports/${rep.id}`}
                      className="flex-1 rounded-lg bg-brand-50 px-3 py-2 text-center text-xs font-semibold text-brand-700 hover:bg-brand-100"
                    >
                      Edit Report
                    </Link>
                    <button
                      type="button"
                      disabled={busyId === rep.id || atLimit}
                      onClick={() => handleDuplicate(rep)}
                      title="Duplicate report"
                      aria-label="Duplicate report"
                      className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busyId === rep.id}
                      onClick={() => handleDelete(rep.id, rep.title)}
                      title="Delete report"
                      aria-label="Delete report"
                      className="rounded-lg border border-slate-200 p-2 text-red-600 hover:bg-red-50 disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">Report Title</th>
                    <th className="px-5 py-3.5">Template</th>
                    <th className="px-5 py-3.5">Last Updated</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {reports.map((rep) => (
                    <tr key={rep.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-4">
                        <Link
                          href={`/reports/${rep.id}`}
                          className="font-semibold text-slate-900 hover:text-brand-700"
                        >
                          {rep.title}
                        </Link>
                      </td>
                      <td className="px-5 py-4 font-mono text-xs text-slate-600">
                        {rep.template_id || 'bgmit-mini-project-v1'}
                      </td>
                      <td className="px-5 py-4 text-slate-600" suppressHydrationWarning>
                        {new Date(rep.updated_at).toLocaleString()}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Link
                            href={`/reports/${rep.id}`}
                            className="rounded-md bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-100"
                          >
                            Edit
                          </Link>
                          <button
                            type="button"
                            disabled={busyId === rep.id || atLimit}
                            onClick={() => handleDuplicate(rep)}
                            title="Duplicate report"
                            className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                          >
                            <Copy className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === rep.id}
                            onClick={() => handleDelete(rep.id, rep.title)}
                            title="Delete report"
                            className="rounded-md border border-slate-200 p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-40"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
      <LegalFooter />
    </div>
  );
}
