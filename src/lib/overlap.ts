// Courses that fit more than one category of a plan, e.g. CS 450 in Digital Hardware: it fills
// "CS 450 or ECE 320" and is also a CS 440–489 course. The app still counts each course once
// (the Calendar does not say a course may count twice); this only lets the student see it.

import type { Catalog, CourseCode, Plan, PlanRequirement } from './types';
import { poolOptions, type PlanGraph } from './graph';

/** Another category a course could count toward. */
export interface AlsoCounts {
  /** Short label: "Upper-year CS elective", "Digital Hardware: CS 450 or ECE 320", "AI electives". */
  label: string;
  /** The requirements behind the label, for a tooltip (e.g. each upper-year pool's rule). */
  detail: string[];
}

interface Category {
  req: PlanRequirement;
  /** Group the overlap is judged by: requirements in the same group are one category. */
  group: string;
  label: string;
  detail: string;
  /** A fixed degree requirement (course or "one of") outside the specialization. */
  core: boolean;
}

const isSpec = (plan: Plan, r: PlanRequirement) =>
  r.group === 'Specialization' || (plan.specialization !== 'none' && r.group === plan.specializationTitle) || (r.kind === 'pool' && r.electiveGroup === 'specialization');

function categoryOf(plan: Plan, r: PlanRequirement): Category {
  const spec = isSpec(plan, r);
  const group = spec ? 'spec' : r.group;
  const specName = plan.specializationTitle;
  if (r.kind === 'pool') {
    return {
      req: r,
      group,
      label: spec ? `${specName}: ${r.title}` : `${r.group} elective`,
      detail: `${r.group === 'Specialization' ? specName : r.group}: ${r.title}`,
      core: false,
    };
  }
  const what = r.kind === 'course' ? r.course : r.options.join(' or ');
  return { req: r, group, label: `${spec ? specName : r.group}: ${what}`, detail: `${spec ? specName : r.group}: ${what}`, core: !spec };
}

const cache = new WeakMap<Plan, Map<CourseCode, Category[]>>();

/** Every requirement each course fits, before the "pools are additional" rule removes plan courses. */
function fits(plan: Plan, catalog: Catalog): Map<CourseCode, Category[]> {
  let m = cache.get(plan);
  if (m) return m;
  m = new Map();
  for (const r of plan.requirements) {
    if (r.kind === 'pool' && r.ruleOnly) continue;
    const codes = r.kind === 'course' ? [r.course] : r.kind === 'oneOf' ? r.options : poolOptions(r, catalog);
    const cat = categoryOf(plan, r);
    for (const c of codes) m.set(c, [...(m.get(c) ?? []), cat]);
  }
  cache.set(plan, m);
  return m;
}

/**
 * Other categories `code` could count toward while it fills requirement `ownReqId`.
 * Left out: requirements in the same group (the three upper-year CS pools are one category), and
 * a core course against an elective pool, since the Calendar says pool courses are additional
 * to the courses the degree requires (CS 341 never counts as a CS 340–398 elective).
 */
export function alsoCountsToward(plan: Plan, catalog: Catalog, code: CourseCode, ownReqId: string | undefined): AlsoCounts[] {
  const all = fits(plan, catalog).get(code) ?? [];
  const own = all.find((c) => c.req.id === ownReqId);
  if (!own) return [];
  const out = new Map<string, AlsoCounts>();
  for (const c of all) {
    if (c.req.id === own.req.id || c.group === own.group) continue;
    if (own.core || c.core) continue;
    const entry = out.get(c.label) ?? { label: c.label, detail: [] };
    if (!entry.detail.includes(c.detail)) entry.detail.push(c.detail);
    out.set(c.label, entry);
  }
  return [...out.values()];
}

/** The requirement a graph node fills: its own plan requirement, or the pool of the slot it fills. */
export function ownRequirement(graph: PlanGraph, id: string): string | undefined {
  const n = graph.nodes.get(id);
  if (!n || n.kind === 'slot') return undefined;
  return n.fills?.reqId ?? (n.origin === 'plan' ? n.reqId : undefined);
}

/** Overlaps for every course on the plan, by node id. Courses with none are left out. */
export function planOverlaps(graph: PlanGraph, catalog: Catalog): Map<string, AlsoCounts[]> {
  const out = new Map<string, AlsoCounts[]>();
  for (const n of graph.nodes.values()) {
    if (!n.code) continue;
    const list = alsoCountsToward(graph.plan, catalog, n.code, ownRequirement(graph, n.id));
    if (list.length) out.set(n.id, list);
  }
  return out;
}

/** One-line form for a dropdown option or tooltip: "also counts for Upper-year CS elective". */
export const alsoText = (list: AlsoCounts[]) => (list.length ? `also counts for ${list.map((a) => a.label).join(', ')}` : '');
