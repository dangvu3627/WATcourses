// Plan resolution: turn a plan, the course catalog and the student's "one of" picks into the
// courses they must take, the prerequisite edges between them, and a term for each.
// Pure functions: the build checks and the app call the same code.

import type { Catalog, Course, CourseCode, Plan, PlanRequirement, ReqNode, Term } from './types';
import { TERMS } from './types';
import { choiceKey, compareByCatalogNumber, splitCode } from './codes';
import { courseEligibility, studentFromPlan } from './eligibility';
import { splitReq } from './reqTree';

export type Choices = Record<string, CourseCode>;

export interface Choice {
  key: string;
  /** Options the student may pick, in default order. */
  options: CourseCode[];
  chosen: CourseCode;
  defaultCode: CourseCode;
  defaultReason?: string;
  /** Where the choice comes from: a plan requirement or a prerequisite rule. */
  from: 'plan' | 'prereq';
  /** Options the Calendar restricts to other students: offered, with a warning. */
  restricted?: CourseCode[];
}

export interface GraphNode {
  /** Course code, or "slot:<requirement id>:<n>" for a pool slot. */
  id: string;
  kind: 'course' | 'slot';
  code?: CourseCode;
  title: string;
  term: Term;
  /** Term came from the build's placement, not from a source. */
  termComputed: boolean;
  /** Why the course is on the path. */
  origin: 'plan' | 'prereq' | 'trace';
  /** Plan requirement id and group. */
  reqId?: string;
  group: string;
  choice?: Choice;
  /** For slots: the pool's options and rule. */
  slot?: SlotInfo;
  /** For a course the student picked for a pool slot: the slot it fills. */
  fills?: SlotInfo & { slotId: string };
  /** The Calendar restricts this course to other students, but the plan names it. */
  restrictedNote?: string[];
  /** The student moved this course (or slot) to another term. */
  moved?: boolean;
}

export interface SlotInfo {
  reqId: string;
  index: number;
  count: number;
  title: string;
  rule: string;
  options: CourseCode[];
  /** Options the Calendar restricts to other students: offered, with a warning. */
  restricted?: CourseCode[];
}

/** A slot's options the student is allowed to take (all of them when every one is restricted). */
function openTo(slot: SlotInfo): CourseCode[] {
  const ok = slot.options.filter((o) => !slot.restricted?.includes(o));
  return ok.length ? ok : slot.options;
}

/** Pools the plan requires that have no slots on the board (breadth: the plan files set no term for it). */
export function offBoardPools(plan: Plan): Extract<PlanRequirement, { kind: 'pool' }>[] {
  return plan.requirements.filter(
    (r): r is Extract<PlanRequirement, { kind: 'pool' }> => r.kind === 'pool' && !r.slotTerms && !r.onPath,
  );
}

/** Key of a pool slot, used as its node id and as its key in `Choices`. */
export const slotId = (reqId: string, index: number) => `slot:${reqId}:${index}`;

export interface GraphEdge {
  from: string;
  to: string;
  kind: 'prereq' | 'coreq';
  minGrade?: number;
}

export interface HiddenCourse {
  code: CourseCode;
  reasons: string[];
  /** Where the course was offered: a plan option, a pool, or a prerequisite alternative. */
  where: string;
}

export interface PlanGraph {
  plan: Plan;
  nodes: Map<string, GraphNode>;
  edges: GraphEdge[];
  hidden: HiddenCourse[];
  /** Courses referenced but missing from the catalog. */
  unknown: CourseCode[];
}

export interface ResolveOptions {
  /** Extra courses to add (for tracing an elective that is not on the path). */
  extraRoots?: CourseCode[];
  /** Terms the student chose by dragging, by node id (course code or slot id). */
  terms?: Record<string, Term>;
}

/** The usual load per term in units (five 0.5-unit courses); more is allowed but flagged. */
export const TERM_UNITS = 2.5;

/** Units when the Calendar gives none: 0.25 for a lab (CS 136L), else 0.5. */
const fallbackUnits = (code: CourseCode) => (/\d{3}L$/.test(code) ? 0.25 : 0.5);

/** A course's units: the Calendar's value, else the fallback rule. */
export function courseUnits(catalog: Catalog, code: CourseCode): number {
  return catalog.courses[code]?.units ?? fallbackUnits(code);
}

/** Units of a node: its course, or for a "Choose 1" slot the units its options share (0.5 when they differ). */
export function nodeUnits(catalog: Catalog, node: GraphNode): number {
  if (node.code) return courseUnits(catalog, node.code);
  const opts = node.slot ? openTo(node.slot) : [];
  const values = new Set(opts.map((c) => courseUnits(catalog, c)));
  return values.size === 1 ? [...values][0] : 0.5;
}

/** "2.5", "3.0", "2.75": units as the Calendar writes them. */
export const formatUnits = (u: number) => (Number.isInteger(u * 2) ? u.toFixed(1) : String(u));

const termIndex = (t: Term) => TERMS.indexOf(t);
const termAt = (i: number): Term => TERMS[Math.max(0, Math.min(TERMS.length - 1, i))];

/**
 * Enriched (advanced) variants: CS 145/146, MATH 145–148 and the "E" courses such as CS 240E.
 * They are always offered but never the default.
 */
export function isEnriched(code: CourseCode): boolean {
  return /^(CS 14[56]|MATH 14[5-8])$/.test(code) || /^[A-Z]+ \d{3}E$/.test(code);
}

/**
 * The default of a "one of": the course the degree names (the plan's `default`) when it is offered,
 * otherwise the lowest catalog number. An enriched variant is never the default.
 */
export function defaultOption(named: CourseCode | undefined, list: CourseCode[]): CourseCode {
  if (named && list.includes(named) && !isEnriched(named)) return named;
  return list.find((c) => !isEnriched(c)) ?? list[0];
}

/** Order options the "one of" default way: lowest catalog number, then subject. */
export function defaultOrder(options: CourseCode[]): CourseCode[] {
  return [...options].sort(compareByCatalogNumber);
}

/** Courses a plan names as required (course requirements and every "one of" option). */
export function planNamedCourses(plan: Plan): Set<CourseCode> {
  const out = new Set<CourseCode>();
  for (const r of plan.requirements) {
    if (r.kind === 'course') out.add(r.course);
    if (r.kind === 'oneOf') r.options.forEach((c) => out.add(c));
  }
  return out;
}

/**
 * The courses a pool allows, expanded from its explicit list and its ranges. Pool requirements
 * are "additional" courses, so courses the plan already requires (e.g. CS 341 in CS 340–398)
 * are left out when `plan` is given.
 */
export function poolOptions(req: Extract<PlanRequirement, { kind: 'pool' }>, catalog: Catalog, plan?: Plan): CourseCode[] {
  const out = new Set<CourseCode>(req.courses ?? []);
  for (const range of req.ranges ?? []) {
    for (const code of Object.keys(catalog.courses)) {
      const { subject, number } = splitCode(code);
      if (subject === range.subject && number >= range.from && number <= range.to) out.add(code);
    }
  }
  if (plan) for (const c of planNamedCourses(plan)) out.delete(c);
  return defaultOrder([...out]);
}

export function resolvePlan(plan: Plan, catalog: Catalog, choices: Choices = {}, opts: ResolveOptions = {}): PlanGraph {
  const student = studentFromPlan(plan);
  const nodes = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  const hidden = new Map<string, HiddenCourse>();
  const unknown = new Set<CourseCode>();
  const eligCache = new Map<CourseCode, ReturnType<typeof courseEligibility>>();
  const course = (code: CourseCode): Course | undefined => catalog.courses[code];
  const elig = (code: CourseCode) => {
    let e = eligCache.get(code);
    if (!e) {
      e = courseEligibility(course(code), student);
      eligCache.set(code, e);
    }
    return e;
  };
  const hide = (code: CourseCode, where: string) => {
    if (!hidden.has(code)) hidden.set(code, { code, reasons: elig(code).reasons, where });
  };
  const title = (code: CourseCode) => course(code)?.title ?? '(not in the Calendar)';

  /**
   * Options of a plan's choice or pool: every option, eligible ones first. A restricted one can
   * still be picked, with a warning.
   */
  const splitOptions = (
    options: CourseCode[],
  ): { list: CourseCode[]; eligible: CourseCode[]; restricted: CourseCode[] } => {
    const known = options.filter((c) => course(c));
    options.filter((c) => !course(c)).forEach((c) => unknown.add(c));
    const ok = defaultOrder(known.filter((c) => elig(c).eligible));
    const bad = defaultOrder(known.filter((c) => !elig(c).eligible));
    if (ok.length === 0) return { list: defaultOrder(known.length ? known : options), eligible: [], restricted: bad };
    return { list: [...ok, ...bad], eligible: ok, restricted: bad };
  };

  /** Earliest term of a course the student picked for a slot: the slot's own term. */
  const slotFloor = new Map<string, { term: number; fromSource: boolean }>();

  const pick = (key: string, list: CourseCode[], fallback: CourseCode): CourseCode =>
    choices[key] && list.includes(choices[key]) ? choices[key] : fallback;

  // 1. Plan requirements
  for (const req of plan.requirements) {
    if (req.kind === 'course') {
      if (!course(req.course)) unknown.add(req.course);
      const e = elig(req.course);
      addNode({
        id: req.course,
        kind: 'course',
        code: req.course,
        title: title(req.course),
        term: req.suggestedTerm ?? '1A',
        termComputed: !req.suggestedTerm,
        origin: 'plan',
        reqId: req.id,
        group: req.group,
        restrictedNote: e.eligible ? undefined : e.reasons,
      });
    } else if (req.kind === 'oneOf') {
      const { list, eligible, restricted } = splitOptions(req.options);
      const preferred = defaultOption(req.default, eligible.length ? eligible : list);
      const key = choiceKey(req.options);
      const chosen = pick(key, list, preferred);
      const e = elig(chosen);
      addNode({
        id: chosen,
        kind: 'course',
        code: chosen,
        title: title(chosen),
        term: req.suggestedTerm ?? '1A',
        termComputed: !req.suggestedTerm,
        origin: 'plan',
        reqId: req.id,
        group: req.group,
        choice:
          list.length > 1
            ? {
                key,
                options: list,
                chosen,
                defaultCode: preferred,
                defaultReason: preferred === req.default ? req.defaultReason : undefined,
                from: 'plan',
                restricted: restricted.length ? restricted : undefined,
              }
            : undefined,
        restrictedNote: e.eligible || !course(chosen) ? undefined : e.reasons,
      });
    } else if (req.kind === 'pool') {
      const options = poolOptions(req, catalog, plan);
      const { list, restricted } = splitOptions(options);
      if (!req.slotTerms && !req.onPath) continue;
      for (let i = 0; i < req.count; i++) {
        const id = slotId(req.id, i);
        const info: SlotInfo = { reqId: req.id, index: i, count: req.count, title: req.title, rule: req.rule, options: req.ruleOnly ? [] : list, restricted: restricted.length ? restricted : undefined };
        // The student's pick for this slot becomes a course on the path. A pick that is not an
        // option, or is already on the path (another slot or requirement), leaves the slot open.
        const picked = choices[id];
        if (picked && list.includes(picked) && !nodes.has(picked) && !req.ruleOnly) {
          const sourceTerm = req.slotTerms?.[i];
          if (sourceTerm) slotFloor.set(picked, { term: termIndex(sourceTerm), fromSource: !req.slotTermsComputed });
          addNode({
            id: picked,
            kind: 'course',
            code: picked,
            title: title(picked),
            term: sourceTerm ?? '1A',
            termComputed: true,
            origin: 'plan',
            reqId: req.id,
            group: req.group,
            fills: { ...info, slotId: id },
            restrictedNote: elig(picked).eligible ? undefined : elig(picked).reasons,
          });
          continue;
        }
        addNode({
          id,
          kind: 'slot',
          title: req.title,
          term: req.slotTerms?.[i] ?? '1A',
          termComputed: !req.slotTerms || !!req.slotTermsComputed,
          origin: 'plan',
          reqId: req.id,
          group: req.group,
          slot: info,
        });
      }
    }
  }
  for (const code of opts.extraRoots ?? []) {
    if (!nodes.has(code) && course(code)) {
      addNode({ id: code, kind: 'course', code, title: title(code), term: '1A', termComputed: true, origin: 'trace', group: 'Traced course' });
    }
  }

  function addNode(n: GraphNode) {
    // Two requirements may name the same course (e.g. CS 452 in a specialization list and a pool):
    // keep the first.
    if (nodes.has(n.id)) return;
    const moved = opts.terms?.[n.id];
    if (moved && TERMS.includes(moved)) {
      n.term = moved;
      n.termComputed = false;
      n.moved = true;
    }
    nodes.set(n.id, n);
  }

  // 2. Prerequisites: walk each course's tree, adding edges to courses on the path and adding
  // courses that are required but not on the plan.
  const expanded = new Set<string>();
  const queue = [...nodes.values()].filter((n) => n.kind === 'course').map((n) => n.id);
  while (queue.length) {
    const id = queue.shift()!;
    if (expanded.has(id)) continue;
    expanded.add(id);
    const c = course(id);
    if (!c) continue;
    const { prereq, coreq } = splitReq(c.req);
    if (prereq) link(id, prereq, 'prereq');
    for (const co of coreq) link(id, co, 'coreq');
  }

  function link(target: string, node: ReqNode, kind: 'prereq' | 'coreq') {
    for (const sel of select(node)) {
      if (!nodes.has(sel.code)) {
        addNode({
          id: sel.code,
          kind: 'course',
          code: sel.code,
          title: title(sel.code),
          term: '1A',
          termComputed: true,
          origin: 'prereq',
          group: 'Prerequisite',
          choice: sel.choice,
          restrictedNote: elig(sel.code).eligible ? undefined : elig(sel.code).reasons,
        });
        queue.push(sel.code);
      }
      if (!edges.some((e) => e.from === sel.code && e.to === target)) {
        edges.push({ from: sel.code, to: target, kind, minGrade: sel.minGrade });
      }
    }
  }

  interface Selected {
    code: CourseCode;
    minGrade?: number;
    choice?: Choice;
  }

  /** Courses that satisfy a requisite tree, preferring what is already on the path. */
  function select(node: ReqNode): Selected[] {
    switch (node.kind) {
      case 'course':
        if (!course(node.code)) {
          unknown.add(node.code);
          return [];
        }
        return [{ code: node.code, minGrade: node.minGrade }];
      case 'all':
        return node.items.flatMap(select);
      case 'coreq':
        return select(node.req);
      case 'oneOf':
        return selectOneOf(node);
      default:
        return [];
    }
  }

  function selectOneOf(node: Extract<ReqNode, { kind: 'oneOf' }>): Selected[] {
    const need = node.count ?? 1;
    const branches = node.items.filter((b) => b.kind !== 'external' && b.kind !== 'raw' && b.kind !== 'level' && b.kind !== 'restriction');
    // A requirement that can also be met outside the course list (e.g. "MATH 104 or 4U Calculus")
    // or by a level: no course is forced.
    if (branches.length < node.items.length && node.items.some((b) => b.kind === 'external')) {
      return branches.filter((b) => coursesIn(b).every((c) => nodes.has(c))).flatMap(select).slice(0, need);
    }
    const usable = branches.filter((b) => coursesIn(b).length > 0 && coursesIn(b).every((c) => course(c) && elig(c).eligible));
    branches
      .filter((b) => !usable.includes(b))
      .flatMap(coursesIn)
      .filter((c) => course(c) && !elig(c).eligible)
      .forEach((c) => hide(c, 'Prerequisite alternative'));
    if (usable.length === 0) return [];
    const score = (b: ReqNode) => {
      const cs = coursesIn(b);
      const on = cs.filter((c) => nodes.has(c)).length;
      return on === cs.length ? 2 : on > 0 ? 1 : 0;
    };
    // Among alternatives already on the path, prefer the one taken earliest.
    const latest = (b: ReqNode) => Math.max(...coursesIn(b).map((c) => termIndex(nodes.get(c)!.term)));
    const satisfied = usable.filter((b) => score(b) === 2).sort((a, b) => latest(a) - latest(b));
    if (satisfied.length >= need) {
      return satisfied.slice(0, need).flatMap(select);
    }
    // Simple alternatives: one dropdown node.
    const simple = usable.every((b) => b.kind === 'course');
    if (simple && need === 1) {
      const options = defaultOrder(usable.map((b) => (b as { code: string }).code));
      const key = choiceKey(options);
      const preferred = defaultOption(undefined, options);
      const chosen = pick(key, options, preferred);
      const grade = (usable.find((b) => (b as { code: string }).code === chosen) as { minGrade?: number }).minGrade;
      return [
        {
          code: chosen,
          minGrade: grade,
          choice: options.length > 1 ? { key, options, chosen, defaultCode: preferred, from: 'prereq' } : undefined,
        },
      ];
    }
    // Complex alternatives: satisfied branches first, then partly satisfied, then fewest new courses.
    const ranked = [...usable].sort((a, b) => {
      const d = score(b) - score(a);
      if (d) return d;
      const na = coursesIn(a).filter((c) => !nodes.has(c)).length;
      const nb = coursesIn(b).filter((c) => !nodes.has(c)).length;
      if (na !== nb) return na - nb;
      const ea = coursesIn(a).some(isEnriched) ? 1 : 0;
      const eb = coursesIn(b).some(isEnriched) ? 1 : 0;
      if (ea !== eb) return ea - eb;
      return compareByCatalogNumber(coursesIn(a)[0], coursesIn(b)[0]);
    });
    return ranked.slice(0, need).flatMap(select);
  }

  // 3. Terms: keep source terms; place everything else in the earliest term after its prerequisites.
  // A computed term is never earlier than the course's own "Level at least" rule, or, without
  // one, than its year (a 300-level course no earlier than 3A).
  const floorOf = (code: CourseCode): number => {
    const c = course(code);
    const levels = c ? splitReq(c.req).levels.filter((l) => !l.program) : [];
    if (levels.length) return Math.max(...levels.map((l) => Math.max(0, termIndex(l.level as Term))));
    const year = Math.floor(splitCode(code).number / 100);
    return Number.isFinite(year) ? Math.max(0, Math.min(3, year - 1)) * 2 : 0;
  };
  placeTerms();

  function placeTerms() {
    const incoming = new Map<string, GraphEdge[]>();
    for (const e of edges) {
      if (!incoming.has(e.to)) incoming.set(e.to, []);
      incoming.get(e.to)!.push(e);
    }
    const done = new Set<string>();
    const visiting = new Set<string>();
    const place = (id: string): number => {
      const n = nodes.get(id)!;
      if (done.has(id) || visiting.has(id)) return termIndex(n.term);
      visiting.add(id);
      let earliest = 0;
      for (const e of incoming.get(id) ?? []) {
        const t = place(e.from);
        earliest = Math.max(earliest, e.kind === 'coreq' ? t : t + 1);
      }
      visiting.delete(id);
      if (n.termComputed && n.kind === 'course') {
        // A picked course stays in its slot's term unless its prerequisites push it later.
        const sf = slotFloor.get(id);
        const t = Math.max(earliest, sf ? sf.term : floorOf(n.code!));
        n.term = termAt(t);
        if (sf && sf.fromSource && t === sf.term) n.termComputed = false;
      }
      done.add(id);
      return termIndex(n.term);
    };
    for (const id of nodes.keys()) place(id);

    // Slots without a source term: the earliest term any of their options could be taken.
    for (const n of nodes.values()) {
      if (n.kind !== 'slot' || !n.termComputed || plan.requirements.some((r) => r.id === n.reqId && r.kind === 'pool' && r.slotTerms)) continue;
      const options = openTo(n.slot!);
      let best = TERMS.length - 1;
      for (const code of options) {
        const c = course(code);
        if (!c) continue;
        const { prereq } = splitReq(c.req);
        const onPath = prereq ? coursesIn(prereq).filter((x) => nodes.has(x)) : [];
        const t = onPath.length ? Math.max(...onPath.map((x) => termIndex(nodes.get(x)!.term))) + 1 : 0;
        best = Math.min(best, Math.max(t, floorOf(code)));
      }
      n.term = termAt(options.length ? best : TERMS.length - 1);
    }
  }

  return { plan, nodes, edges, hidden: [...hidden.values()], unknown: [...unknown].sort() };
}

/** Every course code in a requisite tree (prereq structure only). */
function coursesIn(node: ReqNode): CourseCode[] {
  switch (node.kind) {
    case 'course':
      return [node.code];
    case 'all':
    case 'oneOf':
      return node.items.flatMap(coursesIn);
    case 'coreq':
      return coursesIn(node.req);
    default:
      return [];
  }
}

// ---------------------------------------------------------------------------
// Tracing

/** Everything needed before a course: transitive prerequisite sources (corequisite links excluded). */
export function ancestors(graph: Pick<PlanGraph, 'edges'>, id: string): Set<string> {
  const into = new Map<string, string[]>();
  for (const e of graph.edges) {
    if (e.kind !== 'prereq') continue;
    if (!into.has(e.to)) into.set(e.to, []);
    into.get(e.to)!.push(e.from);
  }
  return walk(id, into);
}

/** Everything a course unlocks: transitive prerequisite targets. */
export function descendants(graph: Pick<PlanGraph, 'edges'>, id: string): Set<string> {
  const out = new Map<string, string[]>();
  for (const e of graph.edges) {
    if (e.kind !== 'prereq') continue;
    if (!out.has(e.from)) out.set(e.from, []);
    out.get(e.from)!.push(e.to);
  }
  return walk(id, out);
}

function walk(start: string, next: Map<string, string[]>): Set<string> {
  const seen = new Set<string>();
  const stack = [...(next.get(start) ?? [])];
  while (stack.length) {
    const n = stack.pop()!;
    if (n === start || seen.has(n)) continue;
    seen.add(n);
    stack.push(...(next.get(n) ?? []));
  }
  return seen;
}

/** Prerequisite cycles (corequisite links excluded), each as a list of node ids. */
export function findCycles(graph: Pick<PlanGraph, 'edges'>): string[][] {
  const out = new Map<string, string[]>();
  for (const e of graph.edges) {
    if (e.kind !== 'prereq') continue;
    if (!out.has(e.from)) out.set(e.from, []);
    out.get(e.from)!.push(e.to);
  }
  const cycles: string[][] = [];
  const state = new Map<string, 1 | 2>();
  const stack: string[] = [];
  const visit = (n: string) => {
    state.set(n, 1);
    stack.push(n);
    for (const m of out.get(n) ?? []) {
      if (state.get(m) === 1) cycles.push([...stack.slice(stack.indexOf(m)), m]);
      else if (!state.has(m)) visit(m);
    }
    stack.pop();
    state.set(n, 2);
  };
  for (const n of out.keys()) if (!state.has(n)) visit(n);
  return cycles;
}

// ---------------------------------------------------------------------------
// Status

export type Status = 'done' | 'now' | 'open' | 'later';

/** Status by current term: earlier terms are done, the current term is in progress, and a later
 * course whose direct prerequisites are all done or in progress is open next term. */
export function statusOf(graph: PlanGraph, id: string, current: Term): Status {
  const n = graph.nodes.get(id);
  if (!n) return 'later';
  const t = termIndex(n.term);
  const c = termIndex(current);
  if (t < c) return 'done';
  if (t === c) return 'now';
  if (n.kind === 'slot') return 'later';
  const pre = graph.edges.filter((e) => e.to === id && e.kind === 'prereq').map((e) => graph.nodes.get(e.from));
  return pre.every((p) => p && termIndex(p.term) <= c) ? 'open' : 'later';
}

/** Courses still to finish before `id` can be taken: ancestors not done and not in progress. */
export function remainingBefore(graph: PlanGraph, id: string, current: Term): string[] {
  return [...ancestors(graph, id)].filter((a) => {
    const n = graph.nodes.get(a);
    return n && termIndex(n.term) > termIndex(current);
  });
}

/** Build check: a node whose source term comes before one of its prerequisites' terms. */
export function termViolations(graph: PlanGraph): { course: string; term: Term; prereq: string; prereqTerm: Term }[] {
  const out: { course: string; term: Term; prereq: string; prereqTerm: Term }[] = [];
  for (const e of graph.edges) {
    const to = graph.nodes.get(e.to)!;
    const from = graph.nodes.get(e.from)!;
    // A prerequisite (or corequisite) placed in a later term than the course that needs it.
    // Same-term prerequisites are reported separately as warnings (they need advisor consent).
    if (termIndex(from.term) > termIndex(to.term)) {
      out.push({ course: e.to, term: to.term, prereq: e.from, prereqTerm: from.term });
    }
  }
  return out;
}

/** Same-term prerequisite pairs (allowed with consent, e.g. CS 350 with ECE 222). */
export function sameTermPrereqs(graph: PlanGraph): { course: string; prereq: string; term: Term }[] {
  return graph.edges
    .filter((e) => e.kind === 'prereq' && graph.nodes.get(e.from)!.term === graph.nodes.get(e.to)!.term)
    .map((e) => ({ course: e.to, prereq: e.from, term: graph.nodes.get(e.to)!.term }));
}

/**
 * Warnings per node for prerequisites placed in the same term as the course that needs them:
 * allowed (a student may get consent), but both boxes are flagged. Corequisites are fine.
 */
export function sameTermWarnings(graph: PlanGraph): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const add = (id: string, msg: string) => out.set(id, [...(out.get(id) ?? []), msg]);
  const label = (id: string) => graph.nodes.get(id)?.code ?? graph.nodes.get(id)?.title ?? id;
  for (const { course, prereq } of sameTermPrereqs(graph)) {
    add(course, `Same term as its prerequisite ${label(prereq)}`);
    add(prereq, `Same term as ${label(course)}, which needs it`);
  }
  return out;
}

export interface MinGrade {
  /** The grade shown on the box: the highest one that applies. */
  grade: number;
  /** Each graded prerequisite, e.g. { code: 'CS 135', grade: 60 }. */
  from: { code: string; grade: number }[];
  /** True when the plan doesn't pin which option is taken, so `grade` is the lowest option's. */
  guess: boolean;
}

function gradedCourses(node: ReqNode | null): { code: string; grade: number }[] {
  if (!node) return [];
  switch (node.kind) {
    case 'course':
      return node.minGrade ? [{ code: node.code, grade: node.minGrade }] : [];
    case 'all':
    case 'oneOf':
      return node.items.flatMap(gradedCourses);
    default:
      return [];
  }
}

/**
 * Minimum grade a course needs in its prerequisites, following the branch the plan takes
 * (CS 136 on a CS 135 path: 60%). If the plan takes an ungraded branch, there's none. If no
 * prerequisite is on the plan at all, the lowest graded option is shown and marked as a guess.
 */
export function minGradeOf(graph: PlanGraph, catalog: Catalog, id: string): MinGrade | null {
  const incoming = graph.edges.filter((e) => e.to === id && e.kind === 'prereq');
  const label = (nid: string) => graph.nodes.get(nid)?.code ?? nid;
  const on = incoming.filter((e) => e.minGrade).map((e) => ({ code: label(e.from), grade: e.minGrade! }));
  if (on.length) return { grade: Math.max(...on.map((g) => g.grade)), from: on, guess: false };
  if (incoming.length) return null;
  const code = graph.nodes.get(id)?.code;
  const course = code ? catalog.courses[code] : undefined;
  if (!course) return null;
  const prereq = splitReq(course.req).prereq;
  const opts = gradedCourses(prereq);
  if (!opts.length) return null;
  // A branch the plan's own courses meet (MATH 239: MATH 136 and MATH 135 ≥60%), even when the
  // graph drew no edges because a level alternative exists.
  const met = metBranch(prereq, (c) => [...graph.nodes.values()].some((n) => n.code === c));
  if (met) return met.length ? { grade: Math.max(...met.map((g) => g.grade)), from: met, guess: false } : null;
  return { grade: Math.min(...opts.map((g) => g.grade)), from: opts, guess: true };
}

/** Grades along a branch the plan meets, preferring ungraded options; null if none is met. */
function metBranch(node: ReqNode | null, onPlan: (code: string) => boolean): { code: string; grade: number }[] | null {
  if (!node) return null;
  switch (node.kind) {
    case 'course':
      return onPlan(node.code) ? (node.minGrade ? [{ code: node.code, grade: node.minGrade }] : []) : null;
    case 'all': {
      const parts = node.items.map((i) => metBranch(i, onPlan));
      return parts.every((p) => p !== null) ? parts.flat() as { code: string; grade: number }[] : null;
    }
    case 'oneOf': {
      if (node.count && node.count > 1) return null;
      const met = node.items.map((i) => metBranch(i, onPlan)).filter((p): p is { code: string; grade: number }[] => p !== null);
      if (!met.length) return null;
      const top = (p: { grade: number }[]) => (p.length ? Math.max(...p.map((g) => g.grade)) : 0);
      return met.sort((a, b) => top(a) - top(b))[0];
    }
    default:
      return null;
  }
}

/** Tooltip for a min-grade badge: "Needs ≥60% in CS 135". */
export function minGradeText(m: MinGrade): string {
  const list = m.from.map((g) => `≥${g.grade}% in ${g.code}`).join(', ');
  return m.guess ? `Needs ${list} (depends on which prerequisite you take)` : `Needs ${list}`;
}

// ---------------------------------------------------------------------------
// Moving courses between terms

export interface TermLoad {
  /** Total units, compared with TERM_UNITS. */
  units: number;
  /** Courses and slots in the term, labs included. */
  courses: number;
  /** Courses that aren't 0.5 units, such as CS 136L (0.25) or MTE 120 (0.75). */
  odd: { id: string; label: string; units: number }[];
}

/** Load per term in units, with the courses that aren't 0.5 units. */
export function termLoad(graph: PlanGraph, catalog: Catalog): Record<Term, TermLoad> {
  const load = Object.fromEntries(TERMS.map((t): [Term, TermLoad] => [t, { units: 0, courses: 0, odd: [] }])) as Record<Term, TermLoad>;
  for (const n of graph.nodes.values()) {
    const u = nodeUnits(catalog, n);
    const l = load[n.term];
    l.units += u;
    l.courses++;
    if (u !== 0.5) l.odd.push({ id: n.id, label: n.code ?? n.title, units: u });
  }
  return load;
}

/** Earliest term the Calendar allows a course by its own "Level at least" rule. */
export function levelFloor(catalog: Catalog, code: CourseCode | undefined): Term | null {
  const c = code ? catalog.courses[code] : undefined;
  const levels = c ? splitReq(c.req).levels.filter((l) => !l.program && TERMS.includes(l.level as Term)) : [];
  if (!levels.length) return null;
  return TERMS[Math.max(...levels.map((l) => termIndex(l.level as Term)))];
}

/**
 * Earliest term a course could be taken by the Calendar alone, as a term index: its prerequisites
 * one term earlier (the easiest branch of each "one of"), corequisites in the same term or
 * earlier, and its "Level at least" rule. Courses on the path count at their path term. Year of
 * the course (a 300-level course) is not a rule and doesn't count here; see suggestedTerm.
 */
function calendarEarliest(graph: PlanGraph, catalog: Catalog, memo = new Map<string, number>()) {
  const visiting = new Set<string>();
  const ofNode = (node: ReqNode): number => {
    switch (node.kind) {
      case 'course':
        return of(node.code) + 1;
      case 'all':
        return Math.max(0, ...node.items.map(ofNode));
      case 'oneOf': {
        // Follow the student's path where it already covers a branch (CS 240, not CS 240E).
        const k = Math.max(1, node.count ?? 1);
        const onPath = node.items.filter((b) => {
          const cs = coursesIn(b);
          return cs.length > 0 && cs.every((c) => graph.nodes.has(c));
        });
        const ts = (onPath.length >= k ? onPath : node.items).map(ofNode).sort((x, y) => x - y);
        return ts.length ? ts[Math.min(k, ts.length) - 1] : 0;
      }
      case 'coreq':
        return Math.max(0, ofNode(node.req) - 1);
      case 'level':
        // A level tied to another program ("2B Systems Design Engineering") still means 2B.
        return TERMS.includes(node.level as Term) ? termIndex(node.level as Term) : 0;
      default:
        return 0;
    }
  };
  const of = (code: CourseCode): number => {
    const n = graph.nodes.get(code);
    if (n) return termIndex(n.term);
    if (memo.has(code)) return memo.get(code)!;
    if (visiting.has(code)) return 0;
    visiting.add(code);
    const c = catalog.courses[code];
    let t = 0;
    if (c) {
      const { prereq, coreq, levels } = splitReq(c.req);
      t = Math.max(
        prereq ? ofNode(prereq) : 0,
        ...coreq.map((q) => Math.max(0, ofNode(q) - 1)),
        ...levels.map((l) => ofNode(l)),
      );
    }
    visiting.delete(code);
    memo.set(code, Math.min(t, TERMS.length - 1));
    return memo.get(code)!;
  };
  return of;
}

/** A course whose requisites live in another school's calendar (e.g. "Applied Cryptography (WLU)"). */
function isElsewhere(c: Course): boolean {
  return !c.requisiteText && /\(WLU\)|Wilfrid Laurier/i.test(`${c.title} ${c.description ?? ''}`);
}

/**
 * Earliest term a course or slot may be dragged to, with the reason, or null when any term works.
 * Only real Calendar rules count: a course can't go before the prerequisites on the path or below
 * its "Level at least" rule; a slot can't go before the soonest term any of its options could be
 * taken, following prerequisite chains through the catalog. Terms the plan itself uses are always
 * allowed, so the plan as given is never refused.
 */
export function earliestTerm(
  graph: PlanGraph,
  catalog: Catalog,
  id: string,
  planTerm?: Term,
): { term: Term; reason: string } | null {
  const n = graph.nodes.get(id);
  if (!n) return null;
  let best: { t: number; reason: string } | null = null;
  if (n.kind === 'course' && n.code) {
    const level = levelFloor(catalog, n.code);
    best = level ? { t: termIndex(level), reason: `the Calendar allows it from level ${level} on` } : { t: 0, reason: '' };
    for (const e of graph.edges) {
      if (e.to !== id || e.from === id) continue;
      const p = graph.nodes.get(e.from)!;
      // A prerequisite in the same term is allowed (flagged as a warning, see sameTermPrereqs).
      const t = termIndex(p.term);
      if (t > best.t) best = { t, reason: `it needs ${p.code ?? p.title} (${p.term}) ${e.kind === 'coreq' ? 'in the same term or earlier' : 'no later than the same term'}` };
    }
  } else if (n.slot && n.slot.options.length) {
    const of = calendarEarliest(graph, catalog);
    for (const code of openTo(n.slot)) {
      const c = catalog.courses[code];
      // Courses taught at Laurier (WLU) publish their requisites in the WLU calendar, not here:
      // unknown, not "none", so they don't lower the floor.
      if (!c || isElsewhere(c)) continue;
      const t = of(code);
      if (!best || t < best.t) {
        // Name what holds the soonest option back: a course it needs, or its own level rule.
        const { prereq } = splitReq(c.req);
        const needs = (prereq ? coursesIn(prereq) : []).filter((x) => of(x) + 1 === t);
        const x = needs.find((y) => graph.nodes.has(y)) ?? needs[0];
        const level = levelFloor(catalog, code);
        const why = x
          ? graph.nodes.has(x)
            ? `it needs ${x} (${graph.nodes.get(x)!.term}) first`
            : `it needs ${x}, which can't be taken before ${TERMS[of(x)]}`
          : level
            ? `the Calendar allows it from level ${level} on`
            : 'its requisites';
        best = { t, reason: `${code}: ${why}` };
      }
    }
    if (best && best.t > 0) best.reason = `no option fits earlier (soonest is ${best.reason})`;
  }
  if (!best || best.t <= 0) return null;
  const t = planTerm ? Math.min(best.t, termIndex(planTerm)) : best.t;
  return t > 0 ? { term: TERMS[t], reason: best.reason } : null;
}

/**
 * The term the plan suggests for a course or slot (its term with no moves), and whether that term
 * comes only from the course's year (a 200-level course is suggested from 2A). A suggestion is not
 * a rule: the course may be moved earlier when earliestTerm allows it.
 */
export function suggestedTerm(
  planGraph: PlanGraph,
  catalog: Catalog,
  id: string,
): { term: Term; yearLevel?: number } | null {
  const n = planGraph.nodes.get(id);
  if (!n) return null;
  if (!n.code || levelFloor(catalog, n.code)) return { term: n.term };
  const year = Math.floor(splitCode(n.code).number / 100);
  // Only a term the app worked out (not one the plan names) can come from the course's year.
  const byYear = n.termComputed && Number.isFinite(year) && year >= 2 && termIndex(n.term) === Math.min(3, year - 1) * 2;
  return byYear ? { term: n.term, yearLevel: year * 100 } : { term: n.term };
}

/**
 * Why a set of moves can't be made, in plain words; empty when it can. A move is refused when it
 * puts a course in or before the term of something it needs (a corequisite may share the term),
 * or below the course's Calendar level. A term may go past TERM_UNITS (it is only flagged). Problems that were already in
 * the plan before the move (e.g. CS 350 with ECE 222 in 3A) are not blamed on it.
 */
export function checkMoves(
  plan: Plan,
  catalog: Catalog,
  choices: Choices,
  before: Record<string, Term>,
  after: Record<string, Term>,
): string[] {
  const g0 = resolvePlan(plan, catalog, choices, { terms: before });
  const g1 = resolvePlan(plan, catalog, choices, { terms: after });
  const label = (g: PlanGraph, id: string) => {
    const n = g.nodes.get(id);
    return n?.code ?? n?.title ?? id;
  };
  const clash = (g: PlanGraph) =>
    new Map(
      g.edges
        .filter((e) => {
          const a = termIndex(g.nodes.get(e.from)!.term);
          const b = termIndex(g.nodes.get(e.to)!.term);
          return a > b;
        })
        .map((e) => [`${e.from}>${e.to}`, e] as const),
    );
  const old = clash(g0);
  const problems: string[] = [];
  for (const [k, e] of clash(g1)) {
    if (old.has(k)) continue;
    const need = g1.nodes.get(e.from)!;
    const course = g1.nodes.get(e.to)!;
    problems.push(
      e.kind === 'coreq'
        ? `${label(g1, e.to)} must be taken with or after ${label(g1, e.from)} (${need.term}).`
        : `${label(g1, e.to)} needs ${label(g1, e.from)} first, but ${label(g1, e.from)} would be in ${need.term} and ${label(g1, e.to)} in ${course.term}.`,
    );
  }
  const gPlan = resolvePlan(plan, catalog, choices);
  for (const [id, t] of Object.entries(after)) {
    if (before[id] === t) continue;
    const floor = earliestTerm(g1, catalog, id, gPlan.nodes.get(id)?.term);
    // A prerequisite clash above already explains the refusal; don't say it twice.
    if (problems.some((p) => p.startsWith(`${label(g1, id)} needs `))) continue;
    if (floor && termIndex(t) < termIndex(floor.term)) {
      problems.push(`${label(g1, id)} can't go before ${floor.term}: ${floor.reason}.`);
    }
  }
  return problems;
}
