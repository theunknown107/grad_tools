/** Saves a local backup as a file the student keeps (docs/51). */

import { BackupError, buildBackup } from '../repositories/local/backup.js';
import type { AccountScope } from '../repositories/local/store.js';
import { isNativeApp } from './system-appearance.js';

/**
 * The Android app's WebView has no download handler: it drops the file without an
 * error, so a "saved" message there would be false.
 */
export const canSaveBackupFile = (): boolean => !isNativeApp();

export const NO_BACKUP_IN_APP = 'The Android app cannot save a backup file yet.';

export async function saveBackupFile(scope: AccountScope): Promise<void> {
  if (!canSaveBackupFile()) throw new BackupError(NO_BACKUP_IN_APP);
  const backup = await buildBackup(scope);
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `gradtools-backup-${backup.exportedAt.slice(0, 10)}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}
