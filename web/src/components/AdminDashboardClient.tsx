'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowLeft,
  Ban,
  CheckCircle2,
  Coins,
  Download,
  Gift,
  Loader2,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
} from 'lucide-react';

interface AdminCoupon {
  id: string;
  code: string;
  credits: number;
  max_redemptions: number | null;
  redeemed_count: number;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
}

interface AdminRedemption {
  id: string;
  coupon_id: string;
  user_id: string;
  user_email: string;
  user_name: string;
  credits_granted: number;
  code_snapshot: string;
  created_at: string;
}

interface AdminOverview {
  users: Array<{
    user_id: string;
    email: string | null;
    full_name?: string;
    college?: string;
    department?: string;
    usn?: string;
    role: string;
    download_credits?: number;
    disabled: boolean;
    disabled_reason: string | null;
    created_at: string;
  }>;
  reports: Array<{
    id: string;
    user_id: string;
    title: string;
    template_id: string;
    status: string;
    updated_at: string;
  }>;
  renderJobs: Array<{
    id: string;
    report_id: string;
    user_id: string;
    job_type: string;
    status: string;
    watermarked: boolean;
    duration_ms: number | null;
    template_id: string | null;
    attempt_count: number;
    cached: boolean;
    error_code: string | null;
    error_message: string | null;
    error_details: unknown;
    created_at: string;
  }>;
  feedback: Array<{
    id: string;
    user_id: string;
    report_id: string | null;
    template_id: string | null;
    message: string;
    status: string;
    created_at: string;
  }>;
  recentDownloadCount: number;
  dailyMetrics: Array<{
    date: string;
    totalRenders: number;
    failedRenders: number;
    failureRatePct: number;
    avgDurationMs: number;
  }>;
}

type TabKey = 'failed' | 'jobs' | 'reports' | 'users' | 'coupons' | 'feedback';

function downloadCsvFile(csvContent: string, fileName: string) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export default function AdminDashboardClient({ adminEmail }: { adminEmail: string }) {
  const [tab, setTab] = useState<TabKey>('failed');
  const [data, setData] = useState<AdminOverview | null>(null);
  const [coupons, setCoupons] = useState<AdminCoupon[]>([]);
  const [couponRedemptions, setCouponRedemptions] = useState<AdminRedemption[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Single coupon creation
  const [newCode, setNewCode] = useState('');
  const [newCredits, setNewCredits] = useState('5');
  const [newMaxRedemptions, setNewMaxRedemptions] = useState('');
  const [newExpiresAt, setNewExpiresAt] = useState('');
  const [creatingCoupon, setCreatingCoupon] = useState(false);

  // Bulk coupon creation
  const [bulkCount, setBulkCount] = useState('10');
  const [bulkCredits, setBulkCredits] = useState('5');
  const [bulkMaxRedemptions, setBulkMaxRedemptions] = useState('1');
  const [bulkPrefix, setBulkPrefix] = useState('');
  const [bulkExpiresAt, setBulkExpiresAt] = useState('');
  const [bulkCsv, setBulkCsv] = useState<string | null>(null);
  const [bulkCreating, setBulkCreating] = useState(false);

  // User credit adjustment
  const [adjustTarget, setAdjustTarget] = useState<{
    user_id: string;
    email: string | null;
    download_credits: number;
  } | null>(null);
  const [adjustDelta, setAdjustDelta] = useState('5');
  const [adjustNote, setAdjustNote] = useState('');
  const [adjusting, setAdjusting] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [overviewResp, couponsResp] = await Promise.all([
        fetch('/api/admin/overview', { cache: 'no-store' }),
        fetch('/api/admin/coupons', { cache: 'no-store' }),
      ]);
      const body = await overviewResp.json();
      if (!overviewResp.ok) throw new Error(body.error || 'Failed to load admin metrics.');
      setData(body as AdminOverview);

      if (couponsResp.ok) {
        const cBody = await couponsResp.json();
        setCoupons((cBody.coupons || []) as AdminCoupon[]);
        setCouponRedemptions((cBody.redemptions || []) as AdminRedemption[]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin load failed.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  async function handleRerun(jobId: string) {
    setBusyId(jobId);
    setNotice(null);
    setError(null);
    try {
      const resp = await fetch(`/api/admin/renders/${jobId}/rerun`, { method: 'POST' });
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(body.error || 'Re-run failed');
      setNotice(`Re-ran job cleanly (${body.durationMs}ms).`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to re-run render.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteReport(reportId: string, title: string) {
    if (!window.confirm(`Admin delete report "${title}" and its storage assets?`)) return;
    setBusyId(reportId);
    setNotice(null);
    setError(null);
    try {
      const resp = await fetch(`/api/admin/reports/${reportId}`, { method: 'DELETE' });
      if (!resp.ok) throw new Error('Delete failed');
      setNotice(`Deleted report ${reportId}`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleDisableUser(userId: string, currentlyDisabled: boolean) {
    setBusyId(userId);
    setNotice(null);
    setError(null);
    try {
      const resp = await fetch(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ disabled: !currentlyDisabled }),
      });
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(body.message || 'Update failed');
      setNotice(`User ${!currentlyDisabled ? 'disabled' : 're-enabled'}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed updating user.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleFeedback(id: string, curStatus: string) {
    setBusyId(id);
    const next = curStatus === 'open' ? 'resolved' : 'open';
    try {
      const resp = await fetch(`/api/admin/feedback/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: next }),
      });
      if (!resp.ok) throw new Error('Failed updating feedback status');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateCoupon() {
    setCreatingCoupon(true);
    setNotice(null);
    setError(null);
    try {
      const resp = await fetch('/api/admin/coupons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: newCode.trim() || undefined,
          credits: Number(newCredits),
          maxRedemptions: newMaxRedemptions.trim() ? Number(newMaxRedemptions) : null,
          expiresAt: newExpiresAt.trim() || null,
        }),
      });
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(body.message || 'Failed creating coupon.');
      setNotice(`Created coupon ${body.coupon.code} (${body.coupon.credits} credits).`);
      setNewCode('');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create coupon.');
    } finally {
      setCreatingCoupon(false);
    }
  }

  async function handleBulkCreate() {
    setBulkCreating(true);
    setNotice(null);
    setError(null);
    try {
      const resp = await fetch('/api/admin/coupons/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          count: Number(bulkCount),
          credits: Number(bulkCredits),
          maxRedemptions: bulkMaxRedemptions.trim() ? Number(bulkMaxRedemptions) : null,
          prefix: bulkPrefix.trim(),
          expiresAt: bulkExpiresAt.trim() || null,
        }),
      });
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(body.message || 'Bulk creation failed.');
      if (body.csv) {
        setBulkCsv(body.csv);
        downloadCsvFile(body.csv, `coupons-${new Date().toISOString().slice(0, 10)}.csv`);
      }
      setNotice(`Generated ${body.coupons?.length || 0} coupons and downloaded CSV.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk generation failed.');
    } finally {
      setBulkCreating(false);
    }
  }

  async function handleToggleCouponActive(id: string, currentlyActive: boolean) {
    setBusyId(id);
    setNotice(null);
    setError(null);
    try {
      const resp = await fetch(`/api/admin/coupons/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !currentlyActive }),
      });
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(body.message || 'Could not update coupon.');
      setNotice(`Coupon ${!currentlyActive ? 'activated' : 'deactivated'}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Coupon update failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleAdjustCredits() {
    if (!adjustTarget) return;
    const delta = Number(adjustDelta);
    if (!Number.isInteger(delta) || delta === 0) {
      setError('Credit delta must be a non-zero integer.');
      return;
    }
    setAdjusting(true);
    setNotice(null);
    setError(null);
    try {
      const resp = await fetch(`/api/admin/users/${adjustTarget.user_id}/credits`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          delta,
          note: adjustNote.trim() || 'Admin credit adjustment',
        }),
      });
      const body = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(body.message || 'Credit adjustment failed.');
      setNotice(
        `Updated ${adjustTarget.email || adjustTarget.user_id}: new balance ${body.balanceAfter} credits.`
      );
      setAdjustTarget(null);
      setAdjustNote('');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed adjusting credits.');
    } finally {
      setAdjusting(false);
    }
  }

  const failedJobs = (data?.renderJobs || []).filter((j) => j.status === 'failed');

  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <Link
              href="/dashboard"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Dashboard</span>
            </Link>
            <div className="flex min-w-0 items-center gap-2">
              <Shield className="h-5 w-5 shrink-0 text-indigo-700" />
              <div className="min-w-0">
                <h1 className="text-sm font-bold text-slate-900 sm:text-base">Admin Operations Console</h1>
                <p className="max-w-[200px] truncate text-xs text-slate-500 sm:max-w-xs">{adminEmail}</p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}
        {notice && (
          <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {notice}
          </div>
        )}

        {/* Top KPI Cards */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
          {[
            ['Users', data?.users.length ?? '—'],
            ['Reports', data?.reports.length ?? '—'],
            ['Recent Jobs', data?.renderJobs.length ?? '—'],
            ['Failed Renders', failedJobs.length],
            ['14d Downloads', data?.recentDownloadCount ?? '—'],
          ].map(([label, val]) => (
            <div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium uppercase text-slate-500">{label}</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{val}</p>
            </div>
          ))}
        </div>

        {/* Daily Metrics Table */}
        <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-brand-700" />
            <h2 className="text-sm font-bold text-slate-900">Daily Render Metrics (Last 14 Days)</h2>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Renders / Day</th>
                  <th className="px-3 py-2">Failures</th>
                  <th className="px-3 py-2">Failure Rate</th>
                  <th className="px-3 py-2">Avg Render Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.dailyMetrics || []).map((row) => (
                  <tr key={row.date}>
                    <td className="px-3 py-2 font-mono">{row.date}</td>
                    <td className="px-3 py-2 font-semibold">{row.totalRenders}</td>
                    <td className="px-3 py-2 text-red-700">{row.failedRenders}</td>
                    <td className="px-3 py-2">{row.failureRatePct}%</td>
                    <td className="px-3 py-2">{row.avgDurationMs} ms</td>
                  </tr>
                ))}
                {(data?.dailyMetrics.length || 0) === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-4 text-center text-slate-400">
                      No render jobs recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Tab selector */}
        <div className="mt-6 flex gap-2 overflow-x-auto border-b border-slate-200 pb-3 sm:flex-wrap sm:overflow-x-visible">
          {(
            [
              ['failed', `Failed Renders (${failedJobs.length})`],
              ['jobs', `All Render Jobs (${data?.renderJobs.length || 0})`],
              ['reports', `Reports (${data?.reports.length || 0})`],
              ['users', `Users (${data?.users.length || 0})`],
              ['coupons', `Coupons (${coupons.length})`],
              ['feedback', `Feedback (${data?.feedback.length || 0})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`shrink-0 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                tab === key
                  ? 'bg-brand-700 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Active Tab Table */}
        <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          {loading && !data ? (
            <div className="flex items-center justify-center p-12">
              <Loader2 className="h-6 w-6 animate-spin text-brand-700" />
            </div>
          ) : tab === 'failed' || tab === 'jobs' ? (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Time</th>
                    <th className="px-4 py-3">Type / Template</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Duration</th>
                    <th className="px-4 py-3">Error Details</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(tab === 'failed' ? failedJobs : data?.renderJobs || []).map((job) => (
                    <tr key={job.id}>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                        {new Date(job.created_at).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold uppercase">{job.job_type}</span>{' '}
                        {job.cached && <span className="text-emerald-700">(cached)</span>}
                        <p className="font-mono text-[11px] text-slate-500">
                          {job.template_id || 'bgmit-mini-project-v1'}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 font-semibold ${
                            job.status === 'succeeded'
                              ? 'bg-emerald-100 text-emerald-800'
                              : job.status === 'failed'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {job.status}
                        </span>
                      </td>
                      <td className="px-4 py-3">{job.duration_ms ? `${job.duration_ms} ms` : '—'}</td>
                      <td className="max-w-sm px-4 py-3 text-red-700">
                        {job.error_message || (job.error_code ? `${job.error_code}` : '—')}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={busyId === job.id}
                          onClick={() => void handleRerun(job.id)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Re-run
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : tab === 'reports' ? (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Title</th>
                    <th className="px-4 py-3">Template</th>
                    <th className="px-4 py-3">Updated</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(data?.reports || []).map((rep) => (
                    <tr key={rep.id}>
                      <td className="px-4 py-3 font-semibold text-slate-900">{rep.title}</td>
                      <td className="px-4 py-3 font-mono">{rep.template_id}</td>
                      <td className="px-4 py-3">{new Date(rep.updated_at).toLocaleString()}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={busyId === rep.id}
                          onClick={() => void handleDeleteReport(rep.id, rep.title)}
                          className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1 font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                        >
                          <Trash2 className="h-3 w-3" />
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : tab === 'users' ? (
            <div className="space-y-4 p-4">
              {adjustTarget && (
                <div className="rounded-lg border border-brand-200 bg-brand-50/50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-900">
                      Adjust Credits for {adjustTarget.email || adjustTarget.user_id} (Current:{' '}
                      {adjustTarget.download_credits})
                    </p>
                    <button
                      type="button"
                      onClick={() => setAdjustTarget(null)}
                      className="text-xs font-semibold text-slate-600 hover:text-slate-900"
                    >
                      Cancel
                    </button>
                  </div>
                  <div className="mt-3 flex flex-wrap items-end gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Delta (+ grant / - revoke)
                      </label>
                      <input
                        type="number"
                        value={adjustDelta}
                        onChange={(e) => setAdjustDelta(e.target.value)}
                        className="mt-1 w-28 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div className="min-w-0 w-full sm:flex-1">
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Reason / Note
                      </label>
                      <input
                        type="text"
                        value={adjustNote}
                        onChange={(e) => setAdjustNote(e.target.value)}
                        placeholder="e.g. Support compensation"
                        className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={adjusting}
                      onClick={() => void handleAdjustCredits()}
                      className="inline-flex items-center gap-1.5 rounded bg-brand-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-800 disabled:opacity-50"
                    >
                      {adjusting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Apply Adjustment
                    </button>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Credits</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Joined</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {(data?.users || []).map((u) => (
                      <tr key={u.user_id}>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          <div>{u.email || u.user_id}</div>
                          {(u.full_name || u.usn) && (
                            <div className="text-[11px] text-slate-500">
                              {[u.full_name, u.usn].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 uppercase">{u.role}</td>
                        <td className="px-4 py-3 font-semibold text-brand-700">
                          {u.download_credits ?? 0}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2 py-0.5 font-semibold ${
                              u.disabled
                                ? 'bg-red-100 text-red-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {u.disabled ? 'disabled' : 'active'}
                          </span>
                        </td>
                        <td className="px-4 py-3">{new Date(u.created_at).toLocaleDateString()}</td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setAdjustTarget({
                                  user_id: u.user_id,
                                  email: u.email,
                                  download_credits: u.download_credits ?? 0,
                                });
                                setAdjustDelta('5');
                              }}
                              className="inline-flex items-center gap-1 rounded border border-brand-200 bg-brand-50 px-2.5 py-1 font-semibold text-brand-800 hover:bg-brand-100"
                            >
                              <Coins className="h-3 w-3" />
                              Credits
                            </button>
                            <button
                              type="button"
                              disabled={busyId === u.user_id}
                              onClick={() => void handleToggleDisableUser(u.user_id, u.disabled)}
                              className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                            >
                              <Ban className="h-3 w-3" />
                              {u.disabled ? 'Enable' : 'Disable'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : tab === 'coupons' ? (
            <div className="space-y-6 p-5">
              {/* Single + Bulk Coupon Generators */}
              <div className="grid gap-5 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-800">
                    <Gift className="h-4 w-4 text-emerald-600" />
                    Create Single Coupon
                  </h3>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Code (blank = auto 12-char)
                      </label>
                      <input
                        type="text"
                        value={newCode}
                        onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                        placeholder="AUTO-GENERATE"
                        className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs uppercase"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Credits
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        value={newCredits}
                        onChange={(e) => setNewCredits(e.target.value)}
                        className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Max Redemptions (blank = unlimited)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={newMaxRedemptions}
                        onChange={(e) => setNewMaxRedemptions(e.target.value)}
                        placeholder="Unlimited"
                        className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Expires At (optional)
                      </label>
                      <input
                        type="datetime-local"
                        value={newExpiresAt}
                        onChange={(e) => setNewExpiresAt(e.target.value)}
                        className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={creatingCoupon}
                    onClick={() => void handleCreateCoupon()}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-800 disabled:opacity-50"
                  >
                    {creatingCoupon ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                    Create Coupon
                  </button>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-800">
                    <Download className="h-4 w-4 text-brand-700" />
                    Bulk Generate Coupons (CSV)
                  </h3>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Count (1–500)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={bulkCount}
                        onChange={(e) => setBulkCount(e.target.value)}
                        className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Credits Each
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        value={bulkCredits}
                        onChange={(e) => setBulkCredits(e.target.value)}
                        className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Max Redemptions Each
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={bulkMaxRedemptions}
                        onChange={(e) => setBulkMaxRedemptions(e.target.value)}
                        className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Optional Prefix (e.g. VTU-)
                      </label>
                      <input
                        type="text"
                        maxLength={8}
                        value={bulkPrefix}
                        onChange={(e) => setBulkPrefix(e.target.value.toUpperCase())}
                        placeholder="VTU-"
                        className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs uppercase"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Expires At (optional)
                      </label>
                      <input
                        type="datetime-local"
                        value={bulkExpiresAt}
                        onChange={(e) => setBulkExpiresAt(e.target.value)}
                        className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={bulkCreating}
                      onClick={() => void handleBulkCreate()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {bulkCreating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                      Generate &amp; Download CSV
                    </button>
                    {bulkCsv && (
                      <button
                        type="button"
                        onClick={() => downloadCsvFile(bulkCsv, 'coupons-batch.csv')}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        Re-download Last CSV
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Coupons List */}
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Code</th>
                      <th className="px-4 py-3">Credits</th>
                      <th className="px-4 py-3">Redeemed</th>
                      <th className="px-4 py-3">Expires</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {coupons.map((c) => (
                      <tr key={c.id}>
                        <td className="px-4 py-3 font-mono font-semibold text-slate-900">{c.code}</td>
                        <td className="px-4 py-3 font-semibold">{c.credits}</td>
                        <td className="px-4 py-3">
                          {c.redeemed_count} / {c.max_redemptions ?? '∞'}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px]">
                          {c.expires_at ? new Date(c.expires_at).toLocaleString() : 'Never'}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2 py-0.5 font-semibold ${
                              c.is_active
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {c.is_active ? 'active' : 'inactive'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            disabled={busyId === c.id}
                            onClick={() => void handleToggleCouponActive(c.id, c.is_active)}
                            className="rounded border border-slate-300 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            {c.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    ))}
                    {coupons.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                          No coupons created yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Who Redeemed Log */}
              <div>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-700">
                  Recent Coupon Redemptions
                </h4>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5">Date</th>
                        <th className="px-4 py-2.5">User</th>
                        <th className="px-4 py-2.5">Code</th>
                        <th className="px-4 py-2.5">Credits</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {couponRedemptions.map((r) => (
                        <tr key={r.id}>
                          <td className="px-4 py-2.5 font-mono text-[11px]">
                            {new Date(r.created_at).toLocaleString()}
                          </td>
                          <td className="px-4 py-2.5">{r.user_email}</td>
                          <td className="px-4 py-2.5 font-mono">{r.code_snapshot}</td>
                          <td className="px-4 py-2.5 font-semibold text-emerald-700">
                            +{r.credits_granted}
                          </td>
                        </tr>
                      ))}
                      {couponRedemptions.length === 0 && (
                        <tr>
                          <td colSpan={4} className="px-4 py-4 text-center text-slate-400">
                            No redemptions recorded yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Submitted</th>
                    <th className="px-4 py-3">Report ID</th>
                    <th className="px-4 py-3">Message</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(data?.feedback || []).map((f) => (
                    <tr key={f.id}>
                      <td className="px-4 py-3 font-mono text-[11px]">
                        {new Date(f.created_at).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px]">{f.report_id || '—'}</td>
                      <td className="max-w-md px-4 py-3 text-slate-800">{f.message}</td>
                      <td className="px-4 py-3 uppercase">{f.status}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={busyId === f.id}
                          onClick={() => void handleToggleFeedback(f.id, f.status)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          {f.status === 'open' ? 'Mark Resolved' : 'Reopen'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
