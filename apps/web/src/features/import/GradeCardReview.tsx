/**
 * Reviewing a semester's grade card before its SGPA is saved.
 *
 * What is kept is what the CGPA calculator keeps: semester, SGPA and the two
 * credit totals (domain/grade-card-cgpa). The courses are shown because they are
 * how the reading is checked: their credits and letters must give the printed
 * SGPA. When they do not, that is said and nothing is changed.
 */

import { AlertTriangle, ArrowRight, CheckCircle2, FileCheck2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { gradeTone } from '../../components/academic/grade-tone.js';
import { Badge } from '../../components/ui/badge.js';
import { Button } from '../../components/ui/button.js';
import { Card } from '../../components/ui/card.js';
import { Callout, Unavailable, toast } from '../../components/ui/feedback.js';
import { Field, Input, Select } from '../../components/ui/field.js';
import {
  firstSemesterOf,
  gradeCardIssues,
  type GradeCardDraft,
  type GradeCardField,
  type GradeCardIssue,
} from '../../domain/grade-card-cgpa.js';
import { gradeCardDraft, type ParsedGradeCard } from '../../domain/grade-card-import.js';
import type { asStudentProfileId } from '../../domain/identity.js';
import { useGradeCards, useProfile } from '../../hooks/useCollection.js';
import { cn } from '../../lib/cn.js';
import { formatCount } from '../../lib/format.js';
import { newId, nowIso } from '../../lib/id.js';
import { SEMESTER_OPTIONS } from './CalendarReview.js';
import { Recorded, ReviewCard, SaveFooter, saveFailure, type SaveState } from './ReviewCard.js';

const FIELDS = [
  { field: 'sgpa', label: 'SGPA on the card', inputMode: 'decimal' },
  { field: 'creditsRegistered', label: 'Credits registered', inputMode: 'numeric' },
  { field: 'creditsEarned', label: 'Credits earned', inputMode: 'numeric' },
] as const;

export function GradeCardReview({
  fileName,
  card,
  profileId,
  preview,
}: {
  readonly fileName: string;
  readonly card: ParsedGradeCard;
  readonly profileId: ReturnType<typeof asStudentProfileId>;
  readonly preview: ReactNode;
}) {
  const { profile } = useProfile();
  const { items: saved, save } = useGradeCards();
  const [draft, setDraft] = useState<GradeCardDraft>(() => gradeCardDraft(card));
  const [issues, setIssues] = useState<readonly GradeCardIssue[]>([]);
  const [state, setState] = useState<SaveState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [compared, setCompared] = useState(false);

  const doubtful = card.rows.filter((row) => row.warning !== null).length;
  const needsCheck = doubtful > 0 || card.warnings.length > 0;
  const manyPages = new Set(card.rows.map((row) => row.page)).size > 1;
  const usn = profile?.usn?.trim() ?? '';
  const existing = saved.find((entry) => entry.semester === Number(draft.semester));
  const update = (field: GradeCardField, value: string): void => {
    setDraft((current) => ({ ...current, [field]: value }));
    setIssues((current) => current.filter((issue) => issue.field !== field));
  };
  const issueFor = (field: GradeCardField) =>
    issues.find((issue) => issue.field === field)?.message;

  const confirm = async (): Promise<void> => {
    if (state === 'saving') return;
    const found = gradeCardIssues(draft, firstSemesterOf(profile));
    setIssues(found);
    if (found.length > 0) return;
    setState('saving');
    setError(null);
    try {
      await save({
        /* One per semester: saving a semester again corrects it. */
        id: existing?.id ?? newId(),
        profileId,
        semester: Number(draft.semester),
        sgpa: Number(draft.sgpa),
        creditsRegistered: Number(draft.creditsRegistered),
        creditsEarned: Number(draft.creditsEarned),
        updatedAt: nowIso(),
      });
      setState('saved');
      toast('Grade card saved.', { tone: 'success' });
    } catch (cause) {
      setState('failed');
      setError(saveFailure(cause, 'Grade card'));
    }
  };

  if (state === 'saved') {
    return (
      <Recorded
        title="Grade card saved."
        label={`Semester ${draft.semester} grade card saved`}
        figures={[
          { label: 'SGPA', value: draft.sgpa },
          { label: 'credits earned', value: draft.creditsEarned },
          { label: 'semester', value: draft.semester },
        ]}
        actions={
          <Button asChild variant="primary" icon={<ArrowRight />}>
            <Link to="/academics?tab=calculator">See your CGPA</Link>
          </Button>
        }
      >
        Its SGPA and credits now count in “CGPA from your grade cards”. No marks were saved: a grade
        card does not print them.
      </Recorded>
    );
  }

  return (
    <ReviewCard
      label={
        card.semester === null
          ? 'Grade card review'
          : `Semester ${String(card.semester)} grade card review`
      }
      title={card.semester === null ? 'Grade card' : `Semester ${String(card.semester)} grade card`}
      meta={
        <>
          {formatCount(card.rows.length, 'course')} read from {fileName}
          {card.semester === null && ' · semester not detected'}
          {card.seatNumber !== null && (
            <span className="block">Seat number: {card.seatNumber}</span>
          )}
        </>
      }
      badges={
        needsCheck ? (
          <Badge tone="warning" icon={<AlertTriangle />}>
            Needs a check
          </Badge>
        ) : (
          <Badge tone="success" icon={<CheckCircle2 />}>
            Agrees with the printed SGPA
          </Badge>
        )
      }
    >
      {needsCheck && (
        <Callout tone="warning" title="Check this card.">
          {card.warnings.join(' ')}
          {doubtful > 0 && ` ${formatCount(doubtful, 'course')} below needs a look.`}
          {!card.severalSemesters && (
            <Button
              size="sm"
              aria-pressed={compared}
              className={cn('gt-hit mt-3 flex', compared && 'bg-success-weak text-success')}
              icon={<CheckCircle2 />}
              onClick={() => setCompared((current) => !current)}
            >
              I compared the figures with my card
            </Button>
          )}
        </Callout>
      )}
      {card.seatNumber !== null &&
        usn !== '' &&
        usn.toUpperCase() !== card.seatNumber.toUpperCase() && (
          <Callout tone="warning" title="Check whose card this is.">
            This card is for {card.seatNumber}, your profile says {usn}.
          </Callout>
        )}
      {existing !== undefined && (
        <Callout tone="info" title="Already saved.">
          Semester {draft.semester} has a grade card with an SGPA of {existing.sgpa.toFixed(2)}.
          Saving this one replaces it.
        </Callout>
      )}
      {preview}

      <Card className="p-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Field label="Semester" error={issueFor('semester')}>
            <Select
              value={draft.semester}
              onValueChange={(value) => update('semester', value)}
              placeholder="Choose…"
              options={SEMESTER_OPTIONS}
            />
          </Field>
          {FIELDS.map(({ field, label, inputMode }) => (
            <Field key={field} label={label} error={issueFor(field)}>
              <Input
                inputMode={inputMode}
                value={draft[field]}
                onChange={(event) => update(field, event.target.value)}
              />
            </Field>
          ))}
        </div>
      </Card>

      {card.rows.length > 0 && (
        <Card className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <caption className="sr-only">Courses read from this grade card</caption>
            <thead className="border-b border-line bg-panel text-left text-[12px] text-ink-3">
              <tr>
                <th scope="col" className="px-5 py-3 font-semibold">
                  Course
                </th>
                <th scope="col" className="px-2 py-3 text-right font-semibold">
                  Credits
                </th>
                <th scope="col" className="px-5 py-3 text-right font-semibold">
                  Grade
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {card.rows.map((row) => (
                <tr key={`${String(row.page)}-${row.subjectCode}`}>
                  <td className="px-5 py-3">
                    <span className="font-medium text-ink">
                      {row.subjectTitle === '' ? row.subjectCode : row.subjectTitle}
                    </span>
                    <span className="block font-mono text-[12px] text-ink-3">
                      {row.subjectCode}
                      {manyPages && ` · page ${String(row.page)}`}
                    </span>
                    {row.warning !== null && (
                      <span className="block text-[12px] text-warning">{row.warning}</span>
                    )}
                  </td>
                  <td className="tnum px-2 py-3 text-right">{row.credits ?? <Unavailable />}</td>
                  <td className="px-5 py-3 text-right">
                    {row.gradeLetter === null ? (
                      <Unavailable />
                    ) : (
                      <Badge tone={gradeTone(row.gradeLetter)}>{row.gradeLetter}</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <SaveFooter
        error={error}
        saving={state === 'saving'}
        disabled={card.severalSemesters || (needsCheck && !compared)}
        onConfirm={() => void confirm()}
        icon={<FileCheck2 />}
        confirmLabel={existing === undefined ? 'Save this grade card' : 'Replace the saved one'}
      />
    </ReviewCard>
  );
}
