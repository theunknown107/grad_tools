/**
 * "Today" on the screens that count down to a date is the student's own day.
 *
 * At 00:30 in Belagavi the UTC date is still yesterday, so a paper sat
 * yesterday was shown as today's and counted as still to sit.
 */

import { cleanup, screen } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ExamsPage } from '../src/features/exams/ExamsPage.js';
import type { SavedExamTimetable, StoredExamEvent } from '../src/domain/exam-import.js';
import { createMemoryRepositories, renderWith } from './helpers.js';

const timetable: SavedExamTimetable = {
  id: 't1',
  profileId: 'p1',
  examCycle: null,
  publicationState: null,
  notification: null,
  fingerprint: 'abc',
  fileName: 'exams.pdf',
  importedAt: '2026-12-01T19:00:00.000Z',
  eventCount: 1,
};

const paper: StoredExamEvent = {
  id: 'e1',
  profileId: 'p1',
  timetableId: 't1',
  examDate: '2027-01-02',
  weekday: null,
  session: null,
  startTime: null,
  endTime: null,
  scheme: null,
  semester: null,
  printed: 'B**301',
  kind: 'pattern',
  codes: [],
};

const zone = process.env.TZ;

beforeAll(() => {
  process.env.TZ = 'Asia/Kolkata';
});

afterAll(() => {
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the exam page just after midnight in India', () => {
  it("counts yesterday's paper as sat", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-02T19:00:00.000Z')); // 00:30 on 3 January

    const { bundle } = createMemoryRepositories({
      examTimetables: [timetable],
      examEvents: [paper],
    });
    renderWith(<ExamsPage />, { repositories: bundle });

    expect(await screen.findByText('Every paper here is behind you')).toBeTruthy();
    // The day it was added, by the same clock: 00:30 on 2 December.
    expect(screen.getByText('2026-12-02')).toBeTruthy();
  });
});
