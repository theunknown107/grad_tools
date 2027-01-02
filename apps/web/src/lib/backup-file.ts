/** Saves a local backup as a file the student keeps (docs/specs/51). */

import { BackupError, buildBackup } from '../repositories/local/backup.js';
import type { AccountScope } from '../repositories/local/store.js';
import { dayOfTimestamp } from './format.js';
import { isNativeApp } from './system-appearance.js';

/** android/app/.../BackupFilePlugin.java: Android's own "save as" screen. */
interface BackupFilePlugin {
  choose(options: { name: string }): Promise<{ chosen: boolean }>;
  write(options: { data: string }): Promise<{ name: string }>;
}

/* One registration per page; boxed because the plugin proxy answers `then` too. */
let pluginBox: Promise<{ readonly native: BackupFilePlugin }> | null = null;
function plugin(): Promise<{ readonly native: BackupFilePlugin }> {
  pluginBox ??= import('@capacitor/core').then(({ registerPlugin }) => ({
    native: registerPlugin<BackupFilePlugin>('BackupFile'),
  }));
  return pluginBox;
}

/**
 * Resolves with the file's name, or null when the student closed Android's save
 * screen. In the Android app a name means the file was written and read back; a
 * browser reports nothing after a download starts. Throws when nothing was saved.
 */
export async function saveBackupFile(scope: AccountScope): Promise<string | null> {
  const backup = await buildBackup(scope);
  const data = JSON.stringify(backup, null, 2);
  const name = `gradtools-backup-${dayOfTimestamp(backup.exportedAt)}.json`;

  if (isNativeApp()) {
    try {
      const { native } = await plugin();
      if (!(await native.choose({ name })).chosen) return null;
      return (await native.write({ data })).name || name;
    } catch {
      throw new BackupError(
        'The backup file was not saved. Try again, or choose another place for it.',
      );
    }
  }

  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
  return name;
}
