import { runStorageAndDbCleanup } from '../src/lib/cleanupService';

async function main() {
  const summary = await runStorageAndDbCleanup();
  console.log('[cleanup-cron]', JSON.stringify(summary));
}

main().catch((err) => {
  console.error('[cleanup-cron] failed:', err);
  process.exit(1);
});
