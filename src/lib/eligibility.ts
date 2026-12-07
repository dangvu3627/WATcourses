// Eligibility: does a course's requisite rule exclude this student's faculty or program?
// The student is always in the Faculty of Mathematics, in Honours Computer Science (BCS or
// BMath), with an optional CS specialization. Level requirements are not used to hide courses.

import type { Course, Plan, ReqNode } from './types';

export interface Student {
  program: string; // 'bcs' | 'bmath'
  specializationTitle: string; // 'None' or e.g. 'Digital Hardware'
  /** Calendar program codes, e.g. "H-Computer Science (BCS)", "CS-Digital Hardware Specialization". */
  memberships: string[];
}

export function studentFromPlan(plan: Plan): Student {
  return { program: plan.program, specializationTitle: plan.specializationTitle, memberships: plan.memberships };
}

// Programs and groups that are never this student, even when the text also says "Math" or "CS".
const OTHER =
  /data science|software eng|\bbse\b|bcfm|computing (?:&|and) financial|engineering|\beng\b|basc|physics|\/phys|minor|joint|\bjh-|double degree|\bbba\b|business|accounting|\bcpa\b|kinesiology|actuarial|statistics|optimization|mathematical|math(?:ematics)?\/|\/math|\bbase\b|teaching|science students|faculty of science|arts|environment|health|\bsci\b|\benv\b|\bahs\b/i;

/** Does one restriction group (a program name or a description) describe this student? */
export function groupMatches(group: string, s: Student): boolean {
  const g = group.trim().toLowerCase().replace(/&amp;/g, '&');
  if (s.memberships.some((m) => m.toLowerCase() === g)) return true;
  // Specializations named in text: "Computer Science/Digital Hardware Specialization".
  if (/specialization|option/.test(g)) {
    if (s.specializationTitle === 'None') return false;
    return g.includes(s.specializationTitle.toLowerCase());
  }
  if (OTHER.test(g)) return false;
  if (/computer science/.test(g)) return true;
  if (/\bmath(?:ematics)?\b/.test(g) || /\bmat\b/.test(g)) return true;
  if (/^(?:honours )?\bbcs\b/.test(g)) return s.program === 'bcs';
  if (/^(?:honours )?\bbmath\b/.test(g)) return s.program === 'bmath';
  return false;
}

/** True when a restriction node lets the student in. */
export function restrictionAllows(node: Extract<ReqNode, { kind: 'restriction' }>, s: Student): boolean {
  const any = node.groups.some((g) => groupMatches(g, s));
  return node.mode === 'only' ? any : !any;
}

export interface Eligibility {
  eligible: boolean;
  /** Restriction texts that shut the student out. */
  reasons: string[];
}

/**
 * Evaluate every restriction in a requisite tree. Under `all` every branch must admit the
 * student; under `oneOf` one admitting branch is enough (a branch with no restriction admits).
 */
export function evaluate(node: ReqNode | null, s: Student): Eligibility {
  if (!node) return { eligible: true, reasons: [] };
  switch (node.kind) {
    case 'restriction': {
      const ok = restrictionAllows(node, s);
      return { eligible: ok, reasons: ok ? [] : [node.text] };
    }
    case 'level':
      // "Level at least 2A Software Engineering": the program part is a restriction.
      if (node.program) {
        const ok = groupMatches(node.program, s);
        return { eligible: ok, reasons: ok ? [] : [node.text] };
      }
      return { eligible: true, reasons: [] };
    case 'all': {
      const parts = node.items.map((i) => evaluate(i, s));
      return { eligible: parts.every((p) => p.eligible), reasons: parts.flatMap((p) => p.reasons) };
    }
    case 'oneOf': {
      const parts = node.items.map((i) => evaluate(i, s));
      const needed = node.count ?? 1;
      const ok = parts.filter((p) => p.eligible).length >= Math.min(needed, parts.length);
      return { eligible: ok, reasons: ok ? [] : parts.flatMap((p) => p.reasons) };
    }
    case 'coreq':
      return evaluate(node.req, s);
    default:
      return { eligible: true, reasons: [] };
  }
}

export function courseEligibility(course: Course | undefined, s: Student): Eligibility {
  if (!course) return { eligible: true, reasons: [] };
  return evaluate(course.req, s);
}
