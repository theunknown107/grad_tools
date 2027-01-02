/**
 * "Delete all my data": removes everything GradTools keeps on this device.
 *
 * Shown only in a build without accounts, where this device holds the only copy.
 * The list below is what the Privacy Policy promises (legal-v1.ts) and what
 * `deleteAllDeviceData` removes; change the three together.
 */

import { useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { Button } from '../../components/ui/button.js';
import { Card } from '../../components/ui/card.js';
import { ConfirmDialog } from '../../components/ui/dialog.js';
import { Callout } from '../../components/ui/feedback.js';
import { Checkbox } from '../../components/ui/field.js';
import { SectionTitle } from '../../components/ui/page.js';
import { NO_BACKUP_IN_APP, canSaveBackupFile, saveBackupFile } from '../../lib/backup-file.js';
import { clearNativeTheme } from '../../lib/system-appearance.js';
import { clearShownNotifications } from '../../lib/system-notifications.js';
import { anyAccountHoldsRecords, deleteAllDeviceData } from '../../repositories/local/store.js';

const REMOVED = [
  'Profile, including name, USN, college and branch',
  'Semesters, subjects, results, marks, grade cards and backlogs',
  'Attendance, timetable, calendars and exam dates',
  'Settings and notes, such as theme, attendance target and notices read',
];

function RemovedList() {
  return (
    <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-ink-2">
      {REMOVED.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

export function DeleteDeviceDataCard({
  onDeleted = () => window.location.replace('/'),
}: {
  /** Every screen still holds the old records in memory, so the app starts again. */
  readonly onDeleted?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [accountRecords, setAccountRecords] = useState(false);
  const [backup, setBackup] = useState<'none' | 'saving' | 'saved' | 'failed'>('none');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = (): void => {
    setUnderstood(false);
    setBackup('none');
    setError(null);
    setOpen(true);
    void anyAccountHoldsRecords().then(setAccountRecords);
  };

  const remove = async (): Promise<void> => {
    setDeleting(true);
    setError(null);
    try {
      await clearNativeTheme();
      await clearShownNotifications();
      /* Last: if anything above failed, no record has been touched. */
      await deleteAllDeviceData();
    } catch {
      setDeleting(false);
      setError('Your data could not be deleted. Your records are still here. Try again.');
      return;
    }
    onDeleted();
  };

  return (
    <Card className="relative overflow-hidden p-6">
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-0.5 bg-danger" />
      <SectionTitle>Delete all my data</SectionTitle>
      <p className="text-[13px] text-ink-2">
        Removes everything GradTools has saved on this device:
      </p>
      <RemovedList />
      <p className="mt-3 text-[12px] text-ink-3">
        Backup files you saved, pages you printed and emails you sent are not removed.
      </p>
      <Button variant="destructive" className="mt-4" icon={<Trash2 />} onClick={start}>
        Delete all my data
      </Button>

      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        destructive
        busy={deleting}
        confirmDisabled={!understood}
        error={error}
        pendingStatus="Deleting your data…"
        title="Delete all your GradTools data from this device?"
        description="GradTools has no other copy, so this cannot be undone. It removes:"
        confirmLabel="Delete everything"
        onConfirm={() => void remove()}
      >
        <RemovedList />
        {accountRecords && (
          <Callout tone="warning" className="mt-4">
            Records saved here by an account you once signed in to are also removed. The backup file
            does not include them.
          </Callout>
        )}
        {canSaveBackupFile() ? (
          <div className="mt-4">
            <Button
              icon={<Download />}
              loading={backup === 'saving'}
              disabled={deleting}
              onClick={() => {
                setBackup('saving');
                void saveBackupFile(null).then(
                  () => setBackup('saved'),
                  () => setBackup('failed'),
                );
              }}
            >
              Save a backup first
            </Button>
            <p role="status" className="mt-2 text-[12px] text-ink-3">
              {backup === 'saved'
                ? 'Backup file created. Check that it is in your downloads before you continue.'
                : backup === 'failed'
                  ? 'The backup file could not be created. Nothing was deleted.'
                  : 'The file holds your records, not your theme and other settings. It is not encrypted.'}
            </p>
          </div>
        ) : (
          <Callout tone="warning" className="mt-4">
            {NO_BACKUP_IN_APP} If you continue, these records are gone for good.
          </Callout>
        )}
        <div className="mt-4 flex items-start gap-3">
          <Checkbox
            id="delete-understood"
            checked={understood}
            onCheckedChange={setUnderstood}
            disabled={deleting}
          />
          <label htmlFor="delete-understood" className="text-[13px] leading-relaxed text-ink">
            I understand that my records will be deleted and cannot be recovered.
          </label>
        </div>
      </ConfirmDialog>
    </Card>
  );
}
