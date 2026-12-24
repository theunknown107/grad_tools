/**
 * The low-attendance alert: opt-in, off until the student turns it on.
 *
 * It speaks when a mark takes a course from at-or-above the student's
 * line to below it, and says the counts it is based on. The line is the
 * student's own target (`attendance-criteria`), never below the official
 * requirement. The figures are the student's own marks, so the wording says so:
 * this is not the college's record.
 */
import { calculateAttendance } from '@gradtools/academic-rules';
import { useSyncExternalStore } from 'react';
import type { Counts } from '../domain/attendance.js';
import { attendanceRules, personalTarget } from './attendance-criteria.js';
import { postAttendanceAlert } from './system-notifications.js';
import { toast } from '../components/ui/feedback.js';

const KEY = 'gradtools:v1:attendance-alerts';

/**
 * Below this many classes one absence swings the percentage by 10 points or
 * more, and an alert is noise. A course already below the line when it reaches
 * this count alerts then. Not an academic rule: it only delays the alert.
 */
export const MIN_CLASSES = 10;

const listeners = new Set<() => void>();

export function attendanceAlertsOn(): boolean {
  try {
    return window.localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}

export function setAttendanceAlerts(on: boolean): void {
  try {
    window.localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    /* Storage unavailable: alerts stay off. */
  }
  for (const listener of listeners) listener();
}

export function useAttendanceAlerts(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    attendanceAlertsOn,
    () => false,
  );
}

export interface LowAttendance {
  readonly title: string;
  readonly body: string;
}

/** What to say about this change, or null when it did not cross the line. */
export function lowAttendance(
  course: string,
  before: Counts,
  after: Counts,
  line: number,
): LowAttendance | null {
  if (after.conducted < MIN_CLASSES) return null;
  const now = calculateAttendance(after.attended, after.conducted, attendanceRules());
  if (!now.ok || now.value.percentage >= line) return null;

  if (before.conducted >= MIN_CLASSES) {
    const was = calculateAttendance(before.attended, before.conducted, attendanceRules());
    if (was.ok && was.value.percentage < line) return null;
  }
  /* Floored: 84.96% must not be announced as "85%, below 85%". */
  const percent = Math.floor(now.value.percentage * 10) / 10;
  return {
    title: `${course}: attendance is below ${String(line)}%`,
    body: `${String(after.attended)} of ${String(after.conducted)} classes attended (${String(percent)}%), from your own marks.`,
  };
}

export function alertIfLow(course: string, before: Counts, after: Counts): void {
  if (!attendanceAlertsOn()) return;
  const alert = lowAttendance(course, before, after, personalTarget());
  if (alert === null) return;
  toast(alert.title, { description: alert.body, tone: 'warning' });
  void postAttendanceAlert(alert.title, alert.body).catch(() => false);
}
