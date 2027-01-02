/** The low-attendance alert: opt-in, on crossing only, from the student's own counts. */
import { cleanup } from '@testing-library/react';
import { screen, waitFor, within } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asStudentProfileId } from '../src/domain/identity.js';
import type { StudentProfile } from '../src/domain/types.js';
import { NotificationSettings } from '../src/features/announcements/NotificationsPage.js';
import { AttendancePage } from '../src/features/attendance/AttendancePage.js';
import {
  attendanceAlertsOn,
  lowAttendance,
  setAttendanceAlerts,
} from '../src/lib/attendance-alerts.js';
import { createMemoryRepositories, renderWith } from './helpers.js';

const counts = (attended: number, conducted: number) => ({ attended, conducted });

describe('lowAttendance', () => {
  it('speaks when a course crosses the line, with the counts behind it', () => {
    expect(lowAttendance('Networks', counts(17, 20), counts(17, 21), 85)).toEqual({
      title: 'Networks: attendance is below 85%',
      body: '17 of 21 classes attended (80.9%), from your own marks.',
    });
  });

  it('is silent at exactly the line, and while the course was already below it', () => {
    expect(lowAttendance('X', counts(17, 19), counts(17, 20), 85)).toBeNull();
    expect(lowAttendance('X', counts(16, 20), counts(16, 21), 85)).toBeNull();
  });

  it('never rounds up to the line it is below', () => {
    // 1699 / 2000 = 84.95%
    expect(lowAttendance('X', counts(1699, 1998), counts(1699, 2000), 85)?.body).toContain('84.9%');
  });

  it('waits until one absence is not most of the percentage', () => {
    expect(lowAttendance('X', counts(0, 0), counts(0, 1), 85)).toBeNull();
    expect(lowAttendance('X', counts(7, 9), counts(7, 10), 85)).not.toBeNull();
  });

  it('follows a higher personal target', () => {
    expect(lowAttendance('X', counts(18, 20), counts(18, 21), 90)?.title).toContain('below 90%');
    expect(lowAttendance('X', counts(18, 20), counts(18, 21), 85)).toBeNull();
  });
});

const profileId = asStudentProfileId('11111111-1111-1111-1111-111111111111');
const profile = (schemeId: string): StudentProfile => ({
  id: profileId,
  authUserId: null,
  displayName: 'Demo',
  usn: null,
  collegeName: null,
  programme: null,
  schemeId,
  branch: null,
  currentSemester: 5,
  createdAt: '',
  updatedAt: '',
});

async function mark(choice: RegExp) {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const { bundle, peek } = createMemoryRepositories({
    profile: profile('vtu-2022'),
    attendance: [
      {
        id: 'a1',
        profileId,
        semester: 5,
        subjectCode: 'BCS501',
        subjectTitle: 'Networks',
        attended: 17,
        conducted: 20,
        updatedAt: '2026-09-01T00:00:00.000Z',
      },
    ],
    timetable: [
      {
        id: 's1',
        profileId,
        classId: 'c1',
        day: 'Wed',
        startTime: '09:00',
        endTime: '10:00',
        subjectCode: 'BCS501',
        activity: null,
        room: null,
        faculty: null,
      },
    ],
  });
  renderWith(<AttendancePage />, { repositories: bundle });
  const control = await screen.findByRole('radiogroup', { name: /attendance for/i });
  await user.click(within(control).getByRole('radio', { name: choice }));
  await waitFor(() => expect(peek.attendance()[0]?.conducted).toBe(21));
}

describe('marking a class', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-09-16T10:30:00'));
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    setAttendanceAlerts(false);
  });

  it('alerts when a missed class takes the course below the target', async () => {
    setAttendanceAlerts(true);
    await mark(/missed/i);
    expect(await screen.findByText(/attendance is below 85%/)).toBeTruthy();
    expect(screen.getByText(/17 of 21 classes attended/)).toBeTruthy();
  });

  it('says nothing unless the student turned it on', async () => {
    await mark(/missed/i);
    expect(screen.queryByText(/attendance is below/)).toBeNull();
  });

  it('says nothing for an attended class', async () => {
    setAttendanceAlerts(true);
    await mark(/attended/i);
    expect(screen.queryByText(/attendance is below/)).toBeNull();
  });
});

it('is off by default and switched in notification settings', async () => {
  window.localStorage.removeItem('gradtools:v1:attendance-alerts');
  expect(attendanceAlertsOn()).toBe(false);
  renderWith(<NotificationSettings />);
  await userEvent.click(await screen.findByRole('switch', { name: 'Low attendance' }));
  expect(attendanceAlertsOn()).toBe(true);
  cleanup();
});
