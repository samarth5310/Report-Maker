import { createAdminClient } from '@/lib/supabase/admin';
import { collectAssetKeys } from '@/lib/assetResolver';
import { buildReportJson, hydrateWizardState } from '@/lib/reportBuilder';

export interface CleanupSummary {
  deletedExpiredPdfs: number;
  deletedOrphanedImages: number;
  pdfRetentionDays: number;
  orphanAgeHours: number;
}

/**
 * Deletes generated PDFs older than `PDF_RETENTION_DAYS` (default 30) and
 * orphaned uploaded images older than `ORPHAN_ASSET_HOURS` (default 24) that
 * are no longer referenced in their parent report's current draft.
 */
export async function runStorageAndDbCleanup(): Promise<CleanupSummary> {
  const admin = createAdminClient();
  const pdfRetentionDays = Math.max(1, Number(process.env.PDF_RETENTION_DAYS || 30));
  const orphanAgeHours = Math.max(1, Number(process.env.ORPHAN_ASSET_HOURS || 24));

  const pdfCutoff = new Date(Date.now() - pdfRetentionDays * 24 * 60 * 60 * 1000).toISOString();
  const assetCutoff = new Date(Date.now() - orphanAgeHours * 60 * 60 * 1000).toISOString();

  // 1. Delete expired generated PDFs (> 30 days)
  const { data: expiredPdfs, error: pdfQueryErr } = await admin
    .from('generated_pdfs')
    .select('id, storage_path')
    .lt('created_at', pdfCutoff)
    .limit(500);

  if (pdfQueryErr) {
    throw new Error(`Cleanup failed reading expired PDFs: ${pdfQueryErr.message}`);
  }

  let deletedExpiredPdfs = 0;
  if (expiredPdfs && expiredPdfs.length > 0) {
    const paths = expiredPdfs.map((r) => r.storage_path).filter(Boolean);
    if (paths.length > 0) {
      await admin.storage.from('generated-pdfs').remove(paths);
    }
    const ids = expiredPdfs.map((r) => r.id);
    const { error: delErr } = await admin.from('generated_pdfs').delete().in('id', ids);
    if (!delErr) {
      deletedExpiredPdfs = ids.length;
    }
  }

  // 2. Delete orphaned report_assets not referenced in report's wizard_state
  const { data: oldAssets, error: assetQueryErr } = await admin
    .from('report_assets')
    .select('id, report_id, storage_path')
    .lt('created_at', assetCutoff)
    .limit(500);

  if (assetQueryErr) {
    throw new Error(`Cleanup failed reading report_assets: ${assetQueryErr.message}`);
  }

  let deletedOrphanedImages = 0;
  if (oldAssets && oldAssets.length > 0) {
    const reportIds = Array.from(new Set(oldAssets.map((a) => a.report_id)));
    const { data: reportRows } = await admin
      .from('reports')
      .select('id, title, wizard_state')
      .in('id', reportIds);

    const referencedByReport = new Map<string, Set<string>>();
    for (const r of reportRows || []) {
      const hydrated = hydrateWizardState(r.wizard_state, r.title);
      const built = buildReportJson(hydrated);
      const refs = new Set(collectAssetKeys(built));
      referencedByReport.set(r.id, refs);
    }

    const orphanAssets = oldAssets.filter((asset) => {
      const activeRefs = referencedByReport.get(asset.report_id);
      if (!activeRefs) return true;
      return !activeRefs.has(`asset://${asset.storage_path}`);
    });

    if (orphanAssets.length > 0) {
      const paths = orphanAssets.map((a) => a.storage_path).filter(Boolean);
      if (paths.length > 0) {
        await admin.storage.from('report-assets').remove(paths);
      }
      const ids = orphanAssets.map((a) => a.id);
      const { error: delAssetErr } = await admin.from('report_assets').delete().in('id', ids);
      if (!delAssetErr) {
        deletedOrphanedImages = ids.length;
      }
    }
  }

  return {
    deletedExpiredPdfs,
    deletedOrphanedImages,
    pdfRetentionDays,
    orphanAgeHours,
  };
}
