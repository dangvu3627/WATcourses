// Shared data model for the build scripts and the app.

/** A course code in display form: subject, one space, catalog number, e.g. "CS 136L". */
export type CourseCode = string;

/** One node of a parsed requisite tree. */
export type ReqNode =
  | { kind: 'all'; items: ReqNode[] }
  /** Satisfied by `count` (default 1) of the items. */
  | { kind: 'oneOf'; items: ReqNode[]; count?: number }
  | { kind: 'course'; code: CourseCode; minGrade?: number }
  /** Must be completed before or taken in the same term. */
  | { kind: 'coreq'; req: ReqNode }
  | { kind: 'antireq'; courses: CourseCode[]; text?: string }
  /** "Open to …" (mode only) or "Not open to …" (mode not). */
  | { kind: 'restriction'; mode: 'only' | 'not'; groups: string[]; text: string }
  /** "Level at least 3A", optionally tied to a program ("Level at least 2A Software Engineering"). */
  | { kind: 'level'; level: string; program?: string; text: string }
  /** A requirement outside the university's course list, e.g. "4U Calculus and Vectors". */
  | { kind: 'external'; text: string }
  /** Text the parser could not read. */
  | { kind: 'raw'; text: string };

export interface Course {
  code: CourseCode;
  subject: string;
  catalogNumber: string;
  title: string;
  description?: string;
  /** Course weight from the Calendar: 0.5 for most courses, 0.25 for labs. Missing when unknown. */
  units?: number;
  /** Raw requisite text as the source published it (API text, or text extracted from Calendar markup). */
  requisiteText: string;
  /** Parsed tree: prerequisites, corequisites, antirequisites and restrictions under one `all`. */
  req: ReqNode | null;
  /** True when no `raw` node remains anywhere in `req`. */
  fullyParsed: boolean;
  /** Where the course data came from. */
  source: 'openapi' | 'calendar';
  /** Calendar page for the course, when known. */
  url?: string;
}

export type Term = '1A' | '1B' | '2A' | '2B' | '3A' | '3B' | '4A' | '4B';
export const TERMS: Term[] = ['1A', '1B', '2A', '2B', '3A', '3B', '4A', '4B'];

export interface CourseRange {
  subject: string;
  from: number;
  to: number;
}

/** A hand-written plan requirement. */
export type PlanRequirement =
  | {
      id: string;
      kind: 'course';
      course: CourseCode;
      group: string;
      suggestedTerm?: Term;
      note?: string;
    }
  | {
      id: string;
      kind: 'oneOf';
      options: CourseCode[];
      group: string;
      suggestedTerm?: Term;
      /** Overrides the lowest-catalog-number default; must cite why. */
      default?: CourseCode;
      defaultReason?: string;
      note?: string;
    }
  | {
      id: string;
      kind: 'pool';
      count: number;
      /** Explicit course options. */
      courses?: CourseCode[];
      /** Course ranges, e.g. CS 340–398. */
      ranges?: CourseRange[];
      /** True when the options cannot be listed (e.g. "any Arts course"): the group shows the rule only. */
      ruleOnly?: boolean;
      /** Human-readable rule, e.g. "3 of CS 340–398, 440–489". */
      rule: string;
      title: string;
      group: string;
      /** Electives-view group key; pools with the same key are shown together. */
      electiveGroup: string;
      /** One term per slot to show on the degree path. Omit to keep the pool off the path. */
      slotTerms?: Term[];
      /** Show slots on the degree path even without slotTerms (their terms are then computed). */
      onPath?: boolean;
      /** Some slot terms were placed by this app rather than taken from a source. */
      slotTermsComputed?: boolean;
      note?: string;
    };

export interface PlanSource {
  title: string;
  url: string;
}

export interface Plan {
  id: string;
  program: string;
  programTitle: string;
  specialization: string;
  specializationTitle: string;
  calendarYear: string;
  sources: PlanSource[];
  notes?: string[];
  /** Program codes the student belongs to, used to read "Enrolled in …" restrictions. */
  memberships: string[];
  requirements: PlanRequirement[];
}

export interface PlanIndexEntry {
  id: string;
  program: string;
  programTitle: string;
  specialization: string;
  specializationTitle: string;
}

export interface Catalog {
  generatedAt: string;
  source: 'openapi' | 'calendar';
  sourceDetail: string;
  courses: Record<CourseCode, Course>;
}
