'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import LegalFooter from '@/components/LegalFooter';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Download,
  FileText,
  Gift,
  History,
  KeyRound,
  Loader2,
  LogOut,
  Save,
  Trash2,
  User,
} from 'lucide-react';

interface ProfileData {
  user_id: string;
  email: string | null;
  full_name: string;
  college: string;
  department: string;
  usn: string;
  role: string;
  download_credits: number;
  disabled: boolean;
  created_at: string;
  updated_at: string;
}

interface RedemptionRow {
  id: string;
  coupon_id: string;
  credits_granted: number;
  code_snapshot: string;
  created_at: string;
}

interface DownloadRow {
  id: string;
  report_id: string;
  revision_hash: string;
  file_name: string;
  created_at: string;
  report_title: string;
}

interface LedgerRow {
  id: string;
  change: number;
  reason: string;
  note: string | null;
  balance_after: number;
  created_at: string;
}

interface ProfileApiResponse {
  profile: ProfileData;
  signInMethod: 'google' | 'email';
  hasPassword: boolean;
  reportCount: number;
  maxReports: number;
  lifetimeCreditsUsed: number;
  redemptions: RedemptionRow[];
  recentDownloads: DownloadRow[];
  ledger: LedgerRow[];
}

export default function ProfileClient() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<ProfileApiResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Editable profile fields
  const [fullName, setFullName] = useState('');
  const [college, setCollege] = useState('');
  const [department, setDepartment] = useState('');
  const [usn, setUsn] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  // Coupon redeem
  const [couponCode, setCouponCode] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [redeemMsg, setRedeemMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Password change
  const [newPassword, setNewPassword] = useState('');
  const [changingPw, setChangingPw] = useState(false);
  const [pwMsg, setPwMsg] = useState<string | null>(null);

  // Delete account
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/profile', { cache: 'no-store' });
      const body = await resp.json();
      if (!resp.ok) throw new Error(body.message || 'Failed to load profile.');
      const profileData = body as ProfileApiResponse;
      setData(profileData);
      setFullName(profileData.profile.full_name || '');
      setCollege(profileData.profile.college || '');
      setDepartment(profileData.profile.department || '');
      setUsn(profileData.profile.usn || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Profile load failed.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  async function handleSaveProfile() {
    setSaving(true);
    setSaveMsg(null);
    try {
      const resp = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ full_name: fullName, college, department, usn }),
      });
      const body = await resp.json();
      if (!resp.ok) throw new Error(body.message || 'Save failed.');
      setData((prev) => prev ? { ...prev, profile: body.profile } : prev);
      setSaveMsg('Profile saved successfully!');
    } catch (err) {
      setSaveMsg(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  }

  async function handleRedeemCoupon() {
    if (!couponCode.trim()) return;
    setRedeeming(true);
    setRedeemMsg(null);
    try {
      const resp = await fetch('/api/coupons/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: couponCode.trim() }),
      });
      const body = await resp.json();
      if (!resp.ok) {
        setRedeemMsg({ ok: false, text: body.message || 'Redemption failed.' });
        return;
      }
      setRedeemMsg({ ok: true, text: body.message || `${body.creditsAdded} credits added!` });
      setCouponCode('');
      setData((prev) =>
        prev
          ? {
              ...prev,
              profile: { ...prev.profile, download_credits: body.balanceAfter },
            }
          : prev
      );
      void loadProfile();
    } catch (err) {
      setRedeemMsg({ ok: false, text: err instanceof Error ? err.message : 'Redemption failed.' });
    } finally {
      setRedeeming(false);
    }
  }

  async function handleChangePassword() {
    if (newPassword.length < 6) {
      setPwMsg('Password must be at least 6 characters.');
      return;
    }
    setChangingPw(true);
    setPwMsg(null);
    try {
      const supabase = createClient();
      const { error: pwErr } = await supabase.auth.updateUser({ password: newPassword });
      if (pwErr) throw pwErr;
      setPwMsg('Password updated successfully!');
      setNewPassword('');
    } catch (err) {
      setPwMsg(err instanceof Error ? err.message : 'Password change failed.');
    } finally {
      setChangingPw(false);
    }
  }

  async function handleDeleteAccount() {
    if (deleteConfirm !== 'DELETE') return;
    setDeleting(true);
    try {
      const resp = await fetch('/api/profile', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmation: 'DELETE' }),
      });
      const body = await resp.json();
      if (!resp.ok) throw new Error(body.message || 'Could not delete account.');
      router.push('/login');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Account deletion failed.');
      setDeleting(false);
    }
  }

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  }

  if (loading && !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <Loader2 className="h-8 w-8 animate-spin text-brand-700" />
      </div>
    );
  }

  const profile = data?.profile;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Dashboard</span>
            </Link>
            <div className="flex items-center gap-2">
              <User className="h-5 w-5 text-brand-700" />
              <h1 className="text-base font-bold text-slate-900">Your Profile</h1>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-100 px-2.5 py-1 text-xs font-semibold text-brand-800 sm:px-3">
              <CreditCard className="h-3.5 w-3.5" />
              {profile?.download_credits ?? 0} credits
            </span>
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

      <main className="mx-auto w-full max-w-4xl flex-1 space-y-5 px-4 py-6 sm:space-y-6 sm:px-6 sm:py-8">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Account Card */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <User className="h-4 w-4 text-brand-700" />
            Account Details
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-600">Email</label>
              <p className="mt-1 break-all rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                {profile?.email || '—'}
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Sign-in Method</label>
              <p className="mt-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 capitalize">
                {data?.signInMethod || '—'}
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Full Name</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                maxLength={100}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">College</label>
              <input
                type="text"
                value={college}
                onChange={(e) => setCollege(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                maxLength={150}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Department</label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                maxLength={120}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">USN (optional)</label>
              <input
                type="text"
                value={usn}
                onChange={(e) => setUsn(e.target.value.toUpperCase())}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono"
                maxLength={20}
                placeholder="e.g. 2LB22CS028"
              />
            </div>
          </div>
          <div className="mt-4 flex items-center gap-3">
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveProfile}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Profile
            </button>
            {saveMsg && (
              <span className="text-xs text-slate-600">{saveMsg}</span>
            )}
          </div>
        </section>

        {/* Change Password (email users only) */}
        {data?.hasPassword && (
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <KeyRound className="h-4 w-4 text-brand-700" />
              Change Password
            </h2>
            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label className="block text-xs font-semibold text-slate-600">New Password</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  minLength={6}
                  placeholder="At least 6 characters"
                />
              </div>
              <button
                type="button"
                disabled={changingPw || newPassword.length < 6}
                onClick={handleChangePassword}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:w-auto"
              >
                {changingPw && <Loader2 className="h-4 w-4 animate-spin" />}
                Update Password
              </button>
            </div>
            {pwMsg && <p className="mt-2 text-xs text-slate-600">{pwMsg}</p>}
          </section>
        )}

        {/* Credits Card */}
        <section className="rounded-xl border border-brand-200 bg-brand-50/30 p-4 shadow-sm sm:p-6">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <CreditCard className="h-4 w-4 text-brand-700" />
            Download Credits
          </h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3 sm:gap-4">
            <div className="rounded-lg border border-brand-200 bg-white p-4 text-center">
              <p className="text-3xl font-bold text-brand-700">{profile?.download_credits ?? 0}</p>
              <p className="mt-1 text-xs text-slate-600">Remaining</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4 text-center">
              <p className="text-3xl font-bold text-slate-900">{data?.lifetimeCreditsUsed ?? 0}</p>
              <p className="mt-1 text-xs text-slate-600">Lifetime Used</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4 text-center">
              <p className="text-3xl font-bold text-slate-900">{data?.reportCount ?? 0}</p>
              <p className="mt-1 text-xs text-slate-600">Reports ({data?.reportCount ?? 0}/{data?.maxReports ?? 20})</p>
            </div>
          </div>
        </section>

        {/* Redeem Coupon */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Gift className="h-4 w-4 text-emerald-600" />
            Redeem Coupon
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Enter a coupon code to add download credits to your account.
          </p>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <input
                type="text"
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-mono text-sm uppercase tracking-widest"
                placeholder="ENTER COUPON CODE"
                maxLength={32}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleRedeemCoupon();
                }}
              />
            </div>
            <button
              type="button"
              disabled={redeeming || !couponCode.trim()}
              onClick={handleRedeemCoupon}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 sm:w-auto"
            >
              {redeeming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gift className="h-4 w-4" />}
              Redeem
            </button>
          </div>
          {redeemMsg && (
            <div
              className={`mt-3 flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium ${
                redeemMsg.ok
                  ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border border-red-200 bg-red-50 text-red-700'
              }`}
            >
              {redeemMsg.ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              {redeemMsg.text}
            </div>
          )}
        </section>

        {/* Redemption History */}
        {(data?.redemptions?.length ?? 0) > 0 && (
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <History className="h-4 w-4 text-brand-700" />
              Coupon Redemptions
            </h2>
            <div className="mt-3 overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 font-semibold text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Code</th>
                    <th className="px-3 py-2">Credits</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data?.redemptions || []).map((r) => (
                    <tr key={r.id}>
                      <td className="px-3 py-2 font-mono">{new Date(r.created_at).toLocaleDateString()}</td>
                      <td className="px-3 py-2 font-mono">{r.code_snapshot}</td>
                      <td className="px-3 py-2 font-semibold text-emerald-700">+{r.credits_granted}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Recent Downloads */}
        {(data?.recentDownloads?.length ?? 0) > 0 && (
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Download className="h-4 w-4 text-brand-700" />
              Recent Downloads
            </h2>
            <div className="mt-3 overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 font-semibold text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Report</th>
                    <th className="px-3 py-2">File</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data?.recentDownloads || []).map((d) => (
                    <tr key={d.id}>
                      <td className="px-3 py-2 font-mono">{new Date(d.created_at).toLocaleDateString()}</td>
                      <td className="px-3 py-2">{d.report_title}</td>
                      <td className="px-3 py-2 font-mono text-[11px]">{d.file_name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* My Reports Summary */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <FileText className="h-4 w-4 text-brand-700" />
            My Reports
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {data?.reportCount ?? 0} of {data?.maxReports ?? 20} reports used.
          </p>
          <Link
            href="/dashboard"
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-100"
          >
            <FileText className="h-4 w-4" />
            Go to Dashboard
          </Link>
        </section>

        {/* Danger Zone */}
        <section className="rounded-xl border border-red-200 bg-red-50/30 p-4 shadow-sm sm:p-6">
          <h2 className="flex items-center gap-2 text-sm font-bold text-red-800">
            <Trash2 className="h-4 w-4" />
            Danger Zone
          </h2>
          <p className="mt-1 text-xs text-red-700">
            Permanently delete your account, all reports, uploaded images, and generated PDFs. This
            action cannot be undone.
          </p>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label className="block text-xs font-semibold text-red-700">
                Type <span className="font-mono">DELETE</span> to confirm
              </label>
              <input
                type="text"
                value={deleteConfirm}
                onChange={(e) => setDeleteConfirm(e.target.value)}
                className="mt-1 w-full rounded-lg border border-red-300 bg-white px-3 py-2 font-mono text-sm"
                placeholder="DELETE"
              />
            </div>
            <button
              type="button"
              disabled={deleteConfirm !== 'DELETE' || deleting}
              onClick={handleDeleteAccount}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50 sm:w-auto"
            >
              {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Delete Account
            </button>
          </div>
        </section>
      </main>
      <LegalFooter />
    </div>
  );
}
