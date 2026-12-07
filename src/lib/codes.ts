import type { CourseCode } from './types';

const CODE_RE = /^([A-Z]{2,8})\s*(\d{3}[A-Z]{0,2})$/;

/** "CS136L" or "cs 136l" -> "CS 136L". Returns null when the text is not a course code. */
export function normalizeCode(text: string): CourseCode | null {
  const m = CODE_RE.exec(text.trim().toUpperCase());
  return m ? `${m[1]} ${m[2]}` : null;
}

export function splitCode(code: CourseCode): { subject: string; number: number; suffix: string } {
  const [subject, rest] = code.split(' ');
  const m = /^(\d+)([A-Z]*)$/.exec(rest ?? '');
  return { subject, number: m ? Number(m[1]) : NaN, suffix: m ? m[2] : '' };
}

/**
 * The "one of" default order: lowest catalog number first; on a tie, alphabetical by subject,
 * then by suffix (so CS 136 comes before CS 136E).
 */
export function compareByCatalogNumber(a: CourseCode, b: CourseCode): number {
  const x = splitCode(a);
  const y = splitCode(b);
  if (x.number !== y.number) return x.number - y.number;
  if (x.subject !== y.subject) return x.subject < y.subject ? -1 : 1;
  return x.suffix < y.suffix ? -1 : x.suffix > y.suffix ? 1 : 0;
}

/** Stable key for a set of alternatives, used to remember the student's pick. */
export function choiceKey(options: CourseCode[]): string {
  return [...options].sort().join('|');
}
