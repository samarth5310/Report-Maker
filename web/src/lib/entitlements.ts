import type { User } from '@supabase/supabase-js';
import type { ReportEntitlements, ReportStatus } from '@/types/report';
import { getUsageLimits } from '@/lib/limits';

export interface EntitlementReportLike {
  id: string;
  template_id?: string | null;
  status?: ReportStatus;
  entitlements?: ReportEntitlements;
}

export interface DownloadEntitlementContext {
  credits?: number | null;
  alreadyDownloadedRevision?: boolean;
  requiredCredits?: number;
}

/**
 * Returns how many credits a new clean export (PDF or Word) requires for the given template.
 * Final Year Project Phase-2 (`bgmit-final-year-phase2-v1`) costs 2 credits; all others cost 1.
 */
export function getExportCreditCost(templateId?: string | null): number {
  return String(templateId || '').trim() === 'bgmit-final-year-phase2-v1' ? 2 : 1;
}

/**
 * Single clean-PDF / Word entitlement gate used before generating or serving clean exports.
 * Returns `true` only if the user is authenticated for the report AND either:
 *   (a) already downloaded this exact `revision_hash` (free re-download), OR
 *   (b) has at least `requiredCredits` download credits (`2` for Phase-2, `1` for others).
 */
export function canDownloadClean(
  user: User | { id: string } | null,
  report: EntitlementReportLike | null,
  ctx: DownloadEntitlementContext = {}
): boolean {
  if (!user?.id || !report?.id) {
    return false;
  }
  if (ctx.alreadyDownloadedRevision) {
    return true;
  }
  const required = Math.max(1, ctx.requiredCredits ?? getExportCreditCost(report.template_id));
  return Number(ctx.credits ?? 0) >= required;
}

export function isEmailVerifiedForExport(user: User | null): boolean {
  const { requireEmailVerifiedForExport } = getUsageLimits();
  if (!requireEmailVerifiedForExport) {
    return true;
  }
  return Boolean(user?.email_confirmed_at);
}
