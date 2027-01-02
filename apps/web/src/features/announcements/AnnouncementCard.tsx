import type { Announcement, AnnouncementCategory } from '@gradtools/shared-types';
import { accountsEnabled } from '../../lib/accounts.js';
import { externalHref } from '../../lib/external-url.js';
import {
  CalendarDays,
  CircleAlert,
  ClipboardList,
  ExternalLink,
  FilePen,
  GraduationCap,
  Info,
  Megaphone,
  Receipt,
  RefreshCw,
  Sun,
  Trophy,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { Badge, type Tone } from '../../components/ui/badge.js';
import { Button } from '../../components/ui/button.js';
import { Card } from '../../components/ui/card.js';
import { deadlineInfo, priorityOf, type Priority } from '../../domain/announcements.js';
import { cn } from '../../lib/cn.js';

export const CATEGORY_LABEL: Record<AnnouncementCategory, string> = {
  results: 'Results',
  exam_timetable: 'Exam timetable',
  exam_registration: 'Exam registration',
  backlog: 'Backlog',
  summer_semester: 'Summer semester',
  revaluation: 'Revaluation',
  fees: 'Fees',
  holiday: 'Holiday',
  academic_calendar: 'Academic calendar',
  college_notice: 'College notice',
  department_notice: 'Department notice',
  sports: 'Sports',
  general: 'General',
};

export const CATEGORY_ICON: Record<AnnouncementCategory, LucideIcon> = {
  results: ClipboardList,
  exam_timetable: CalendarDays,
  exam_registration: FilePen,
  backlog: CircleAlert,
  summer_semester: Sun,
  revaluation: RefreshCw,
  fees: Receipt,
  holiday: CalendarDays,
  academic_calendar: CalendarDays,
  college_notice: Megaphone,
  department_notice: GraduationCap,
  sports: Trophy,
  general: Info,
};

export const CATEGORY_TONE: Record<AnnouncementCategory, Tone> = {
  results: 'accent',
  exam_timetable: 'warning',
  exam_registration: 'warning',
  backlog: 'danger',
  summer_semester: 'schedule',
  revaluation: 'info',
  fees: 'neutral',
  holiday: 'success',
  academic_calendar: 'schedule',
  college_notice: 'neutral',
  department_notice: 'neutral',
  sports: 'success',
  general: 'neutral',
};

const PRIORITY: Record<Priority, { text: string; tone: Tone } | null> = {
  urgent: { text: 'Urgent', tone: 'danger' },
  important: { text: 'Important', tone: 'warning' },
  normal: null,
  informational: null,
};

export function formatNoticeDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function deadlineWording(daysLeft: number, passed: boolean): string {
  if (passed) return 'closed';
  if (daysLeft <= 0) return 'today';
  if (daysLeft === 1) return 'tomorrow';
  return `in ${String(daysLeft)} days`;
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return 'the original site';
  }
}

/** The element id a notification links to, so it opens this notice, not the list's top. */
export function announcementAnchor(id: string): string {
  return `announcement-${id}`;
}

export function AnnouncementCard({
  announcement,
  relevant,
  targeted,
  forYou,
}: {
  readonly announcement: Announcement;
  readonly relevant: boolean;
  readonly targeted: boolean;
  /** Established as this student's (domain `isForYou`): the only "For you". */
  readonly forYou: boolean;
}) {
  const [open, setOpen] = useState(false);
  const now = new Date();
  const priority = PRIORITY[priorityOf(announcement, now)];
  const deadline = deadlineInfo(announcement, now);
  const long = announcement.body !== null && announcement.body.length > 220;

  return (
    <Card
      asChild
      className={cn('scroll-mt-24 p-5 outline-none', forYou && 'relative overflow-hidden')}
    >
      <article id={announcementAnchor(announcement.id)} tabIndex={-1}>
        {/*
          The "for you" edge is a FILLED span: a `border-l-accent` edge renders
          in the neutral hairline colour (index.css neutralises coloured borders
          by design). Decorative; "For you" below says it in words.
        */}
        {forYou && (
          <span aria-hidden="true" className="absolute inset-y-0 left-0 w-0.5 bg-accent" />
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={CATEGORY_TONE[announcement.category]}>
            {CATEGORY_LABEL[announcement.category]}
          </Badge>
          {priority !== null && <Badge tone={priority.tone}>{priority.text}</Badge>}
          {announcement.origin === 'demo_fixture' && <Badge tone="warning">Demo data</Badge>}
          {forYou && <span className="text-[12px] font-medium text-accent-ink">● For you</span>}
          {announcement.publishedAt !== null && (
            <time
              dateTime={announcement.publishedAt}
              className="ml-auto font-mono text-[12px] text-ink-3"
            >
              {formatNoticeDate(announcement.publishedAt)}
            </time>
          )}
        </div>
        <h3 className="mt-2.5 text-[17px] leading-snug font-semibold tracking-[-0.01em] text-ink">
          {announcement.title}
        </h3>
        {deadline !== null && (
          <p
            className={cn(
              'mt-1 text-[13px] font-medium',
              deadline.passed ? 'text-ink-3' : 'text-warning',
            )}
          >
            Deadline: <time dateTime={deadline.at}>{formatNoticeDate(deadline.at)}</time> (
            {deadlineWording(deadline.daysLeft, deadline.passed)})
          </p>
        )}
        {announcement.body !== null && (
          <p
            className={cn(
              'mt-1.5 max-w-2xl text-[13px] leading-relaxed whitespace-pre-line text-ink-2',
              long && !open && 'line-clamp-3',
            )}
          >
            {announcement.body}
          </p>
        )}
        {long && (
          <Button
            variant="link"
            size="text"
            className="mt-1"
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? 'Show less' : 'Read the full notice'}
          </Button>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-ink-3">
          <span>{announcement.publisher}</span>
          {!relevant && targeted && <span>Not for your branch or semester</span>}
          {/* Only a safe http(s) URL becomes a link; a script-scheme URL is
              dropped entirely rather than rendered as a dead link. */}
          {externalHref(announcement.canonicalUrl) !== undefined && (
            <a
              href={externalHref(announcement.canonicalUrl)}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="inline-flex items-center gap-1 font-medium text-accent-ink underline-offset-4 hover:underline"
            >
              <ExternalLink className="size-3.5" aria-hidden="true" />
              Open the original on {hostOf(announcement.canonicalUrl ?? '')}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          )}
        </div>
      </article>
    </Card>
  );
}

/** Says plainly that the list is the bundled snapshot of vtu.ac.in, not a live feed. */
export function SnapshotNote({ at }: { readonly at: string }) {
  const day = new Date(at).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return (
    <p className="text-[12px] text-ink-3">
      Latest notices from vtu.ac.in, captured {day}.{' '}
      {accountsEnabled()
        ? 'Live updates resume when GradTools can reach its server.'
        : 'This version does not update them. Check vtu.ac.in for newer ones.'}
    </p>
  );
}
