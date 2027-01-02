/**
 * Reading a VTU grade card: credits, letter grades, SGPA and CGPA.
 *
 * Authority: docs/specs/53 · 22OB 6.6, 6.9(1), Table 6.6
 *
 * A grade card prints no marks, and a provisional result prints no grades, so
 * they are different documents with different readers. This one takes what is
 * printed and CHECKS it, and changes nothing: the SGPA is worked out again from
 * the credits and letters that were read, and when the two disagree something
 * was misread and the student is told to look.
 */

import {
  calculateSGPA,
  getRuleSet,
  VTU_2022_RULE_SET_ID,
  VTU_2025_RULE_SET_ID,
} from '@gradtools/academic-rules';
import type { GradeCardDraft } from './grade-card-cgpa.js';
import { SURE, type ImportLine } from './result-import.js';
import { readResultTables, type TableText } from './result-table.js';

export interface GradeCardRow {
  readonly subjectCode: string;
  readonly subjectTitle: string;
  readonly credits: number | null;
  readonly gradeLetter: string | null;
  readonly page: number;
  readonly sourceLine: string;
  /** Why this row needs a look, or null. */
  readonly warning: string | null;
}

export interface ParsedGradeCard {
  readonly semester: number | null;
  /** Two semesters' rows on one card: nothing here can be saved as one of them. */
  readonly severalSemesters: boolean;
  readonly rows: readonly GradeCardRow[];
  /** As printed, to two decimals. Null when not printed or not readable. */
  readonly sgpa: string | null;
  readonly cgpa: string | null;
  readonly creditsRegistered: number | null;
  readonly creditsEarned: number | null;
  readonly seatNumber: string | null;
  /** Recomputed from the rows; null when the rules for this scheme are not held. */
  readonly calculatedSgpa: number | null;
  readonly warnings: readonly string[];
}

/** 22OB Table 6.6, with the letters that carry no credits. */
const LETTERS = new Set('O A+ A B+ B C P F DX AU AB PP NP IC W'.split(' '));
/** Letters a course can have without its credits being earned. */
const NOT_EARNED = new Set('F DX AB NP IC W'.split(' '));

/** Whether these lines are a grade card rather than a provisional result. */
export function isGradeCard(lines: readonly ImportLine[]): boolean {
  const text = lines.map((line) => line.text).join('\n');
  return /\bgrade\s*card\b/i.test(text) && /\bSGPA\b/i.test(text);
}

/** A line that ends the way a course's does: credits, a letter, perhaps credits earned. */
const COURSE_ENDING =
  /\s\d{1,2}(?:\.0+)?\s+(?:O|[AB]\+?|[CPFW]|DX|AU|AB|PP|NP|IC)(?:\s+\d{1,2}(?:\.0+)?)?$/;

const figure = (text: string, name: string): string | null =>
  new RegExp(`${name}\\s*[:-]?\\s*(\\d{1,2}\\.\\d{2})(?!\\d)`, 'i').exec(text)?.[1] ?? null;

export function parseGradeCard(
  lines: readonly ImportLine[],
  placed: readonly TableText[],
): ParsedGradeCard {
  const text = lines.map((line) => line.text).join('\n');
  const found = readResultTables(placed).grades;
  const semesters = new Set(found.map((row) => row.semester));
  const warnings: string[] = [];

  const rows = found.map((row): GradeCardRow => {
    const credits = row.cells.credits === undefined ? null : Number(row.cells.credits);
    const letter = row.cells.grade ?? null;
    const earned = row.cells.earned === undefined ? null : Number(row.cells.earned);
    const warning =
      credits === null
        ? 'The credits could not be read.'
        : letter === null
          ? 'The grade could not be read.'
          : !LETTERS.has(letter)
            ? `"${letter}" is not a VTU grade letter.`
            : earned !== null && earned !== (NOT_EARNED.has(letter) ? 0 : credits)
              ? 'The credits earned do not fit the grade.'
              : row.confidence !== null && row.confidence < SURE
                ? 'Part of this row was hard to read.'
                : null;
    return {
      subjectCode: row.code,
      subjectTitle: row.title,
      credits,
      gradeLetter: letter,
      page: row.page,
      sourceLine: row.line,
      warning,
    };
  });

  const sgpa = figure(text, 'SGPA');
  const whole = rows.every((row) => row.credits !== null && row.gradeLetter !== null);
  const sum = (kept: readonly GradeCardRow[]): number =>
    kept.reduce((total, row) => total + (row.credits ?? 0), 0);
  const known = rows.length > 0 && whole;

  /*
   * BY THE CODES' OWN SCHEME. GradTools holds the 2022 and 2025 tables; an older
   * scheme's letters are worth other points, and a check against the wrong table
   * would raise doubts about a correct reading, so there is none.
   */
  const all = (pattern: RegExp): boolean => rows.every((row) => pattern.test(row.subjectCode));
  const scheme = all(/^B/) ? VTU_2022_RULE_SET_ID : all(/^1B/) ? VTU_2025_RULE_SET_ID : null;
  const rules = scheme === null ? undefined : getRuleSet(scheme);
  let calculated: number | null = null;
  if (known && rules !== undefined) {
    const outcome = calculateSGPA(
      rows.map((row) => ({
        credits: row.credits as number,
        gradeLetter: row.gradeLetter as string,
        subjectCode: row.subjectCode,
      })),
      rules,
    );
    if (outcome.ok) calculated = outcome.value;
  }

  if (semesters.size > 1)
    warnings.push('This card has more than one semester on it. Save one semester at a time.');
  if (rows.length === 0) warnings.push('The table on this card could not be read.');
  if (sgpa === null) warnings.push('The SGPA could not be read.');
  else if (calculated !== null && Math.abs(calculated - Number(sgpa)) > 0.0051)
    warnings.push(
      `The credits and grades read here give an SGPA of ${calculated.toFixed(2)}, but the card says ${sgpa}. One of them was misread.`,
    );
  else if (calculated === null && rows.length > 0)
    warnings.push('The SGPA could not be checked against the grades on this card.');

  /*
   * A COURSE THAT WAS NOT READ IS SAID SO. Its code misread, the row is gone, and
   * where the grades are alike the SGPA of the rest still agrees with the card.
   */
  const codes = rows.map((row) => row.subjectCode);
  const missed = lines.filter((line) => {
    const tight = line.text.replace(/\s/g, '');
    return COURSE_ENDING.test(line.text.trim()) && !codes.some((code) => tight.includes(code));
  }).length;
  if (missed > 0)
    warnings.push(
      `${missed === 1 ? 'One line looks like a course' : `${String(missed)} lines look like courses`} but could not be read. Check the credits against your card.`,
    );
  const earned = known
    ? sum(rows.filter((row) => !NOT_EARNED.has(row.gradeLetter as string)))
    : null;
  const printedEarned = /total\s+credits\s+earned\s*[:-]?\s*(\d{1,3})(?!\d)/i.exec(text)?.[1];
  if (
    earned !== null &&
    printedEarned !== undefined &&
    semesters.size === 1 &&
    Number(printedEarned) !== earned
  )
    warnings.push(
      `The courses read here come to ${String(earned)} credits earned, but the card says ${printedEarned}. Check that no course is missing.`,
    );

  const semester = [...semesters][0] ?? null;
  return {
    semester:
      semesters.size === 1 && semester !== null && semester >= 1 && semester <= 8 ? semester : null,
    severalSemesters: semesters.size > 1,
    rows,
    sgpa,
    cgpa: figure(text, 'CGPA'),
    creditsRegistered: known ? sum(rows) : null,
    creditsEarned: earned,
    seatNumber: /\b(\d[A-Z]{2}\d{2}[A-Z]{2}\d{3})\b/.exec(text)?.[1] ?? null,
    calculatedSgpa: calculated,
    warnings,
  };
}

/** What the student confirms, filled in from the card. Empty where it was not read. */
export function gradeCardDraft(card: ParsedGradeCard): GradeCardDraft {
  const text = (value: number | null): string => (value === null ? '' : String(value));
  return {
    semester: text(card.semester),
    sgpa: card.sgpa ?? '',
    creditsRegistered: text(card.creditsRegistered),
    creditsEarned: text(card.creditsEarned),
  };
}
