// Derives everything the views show from the URL state. Pure data; no React here except useMemo
// in useModel.
import { useMemo } from 'react';
import type { Course, CourseCode, Plan, ReqNode, Term } from './lib/types';
import { TERMS } from './lib/types';
import {
  ancestors,
  descendants,
  earliestTerm,
  minGradeOf,
  type MinGrade,
  suggestedTerm,
  poolOptions,
  remainingBefore,
  resolvePlan,
  statusOf,
  type GraphNode,
  type PlanGraph,
  type Status,
  sameTermWarnings,
} from './lib/graph';
import { courseEligibility, studentFromPlan } from './lib/eligibility';
import { alsoCountsToward, planOverlaps, type AlsoCounts } from './lib/overlap';
import { describe, splitReq } from './lib/reqTree';
import { catalog, plans } from './data';
import type { AppState } from './urlState';

export type Role = 'sel' | 'anc' | 'desc' | 'dim' | 'none';

export interface ChainStep {
  id: string;
  code: string;
  title: string;
  term: Term;
  status: Status;
  onPath: boolean;
}

export interface Selection {
  id: string;
  node?: GraphNode;
  course?: Course;
  /** Graph used for the trace: the plan graph, or the plan graph plus the selected elective. */
  traceGraph: PlanGraph;
  anc: Set<string>;
  desc: Set<string>;
  chain: ChainStep[];
  unlocks: { id: string; code: string }[];
  /** Electives in this plan that list the course as a prerequisite. */
  opensElectives: string[];
  remaining: number;
  term?: Term;
  termComputed?: boolean;
  status?: Status;
  onPath: boolean;
}

export interface ElectiveItem {
  code: CourseCode;
  title: string;
  after: string;
}

export interface ElectivePool {
  id: string;
  title: string;
  rule: string;
  count: number;
  ruleOnly: boolean;
  onPath: boolean;
  note?: string;
  items: ElectiveItem[];
  hiddenCount: number;
}

export interface ElectiveGroup {
  key: string;
  title: string;
  pools: ElectivePool[];
}

export interface Model {
  plan: Plan;
  graph: PlanGraph;
  byTerm: Record<Term, GraphNode[]>;
  status: (id: string) => Status;
  /** Earliest term a course or slot may be moved to (null: any term). */
  earliest: (id: string) => { term: Term; reason: string } | null;
  /** The plan's own term for a course or slot (a suggestion, not a rule). */
  suggested: (id: string) => { term: Term; yearLevel?: number } | null;
  role: (id: string) => Role;
  /** Warnings for a course: restricted by the Calendar, or in the same term as a prerequisite. */
  warnings: (id: string) => string[];
  /** Other categories a course on the plan could also count toward (a note; never counted twice). */
  overlaps: (id: string) => AlsoCounts[];
  /** Minimum grade needed in its prerequisites on this path (CS 136: 60% in CS 135). */
  minGrade: (id: string) => MinGrade | null;
  /** The same for an option of a picker that fills requirement `reqId`. */
  alsoFor: (code: CourseCode, reqId: string | undefined) => AlsoCounts[];
  selection: Selection | null;
  electives: ElectiveGroup[];
  electiveCount: number;
  hiddenNote: string;
  restrictedRequired: GraphNode[];
  counts: { required: number; now: number; openNext: number; done: number };
}

const GROUP_TITLES: Record<string, string> = {
  'upper-cs': 'Upper-year CS',
  specialization: 'Specialization',
  math: 'Math courses',
  communication: 'Communication',
  breadth: 'Breadth (non-math)',
};

/** One-line prerequisite summary that follows the student's path: "After CS 350, STAT 231". */
export function prereqSummary(course: Course | undefined, graph: PlanGraph): string {
  if (!course) return 'Not in the Calendar';
  const { prereq, coreq } = splitReq(course.req);
  const coreqText = coreq.length ? `With ${[...new Set(coreq.flatMap((c) => describe(c).split(' and ')))].join(', ')}` : '';
  if (!prereq) return coreqText || 'No course prerequisites';
  const on = (c: string) => graph.nodes.has(c);
  const codesIn = (n: ReqNode): string[] =>
    n.kind === 'course' ? [n.code] : n.kind === 'all' || n.kind === 'oneOf' ? n.items.flatMap(codesIn) : [];
  const render = (n: ReqNode): string[] => {
    switch (n.kind) {
      case 'course':
        return [n.code];
      case 'all':
        return n.items.flatMap(render);
      case 'oneOf': {
        const branches = n.items.filter((b) => codesIn(b).length);
        if (!branches.length) return [];
        const hit = branches.find((b) => codesIn(b).every(on));
        if (hit) return render(hit);
        const simple = branches.every((b) => b.kind === 'course');
        if (simple) return [branches.map((b) => (b as { code: string }).code).join(' or ')];
        return render(branches[0]);
      }
      default:
        return [];
    }
  };
  const parts = [...new Set(render(prereq))];
  const after = parts.length ? 'After ' + parts.join(', ') : '';
  const withText = coreqText && after ? coreqText.replace(/^With/, 'with') : coreqText;
  return [after, withText].filter(Boolean).join('; ') || 'No course prerequisites';
}

export function useModel(state: AppState): Model {
  const plan = plans[`${state.program}--${state.specialization}`] ?? plans['bcs--none'];

  const graph = useMemo(() => resolvePlan(plan, catalog, state.choices, { terms: state.moves }), [plan, state.choices, state.moves]);

  const planGraph = useMemo(() => resolvePlan(plan, catalog, state.choices), [plan, state.choices]);

  const base = useMemo(() => {
    const byTerm = Object.fromEntries(TERMS.map((t) => [t, [] as GraphNode[]])) as Record<Term, GraphNode[]>;
    for (const n of graph.nodes.values()) byTerm[n.term].push(n);
    for (const t of TERMS) {
      byTerm[t].sort((a, b) => {
        // Plan courses first, then prerequisites the plan pulls in, then slots.
        const rank = (n: GraphNode) => (n.kind === 'slot' || n.fills ? 2 : n.origin === 'plan' ? 0 : 1);
        return rank(a) - rank(b) || (a.code ?? a.id).localeCompare(b.code ?? b.id);
      });
    }
    return { byTerm };
  }, [graph]);

  const statusMap = useMemo(() => {
    const m = new Map<string, Status>();
    for (const id of graph.nodes.keys()) m.set(id, statusOf(graph, id, state.term));
    return m;
  }, [graph, state.term]);

  const student = useMemo(() => studentFromPlan(plan), [plan]);

  const electives = useMemo(() => {
    const groups: ElectiveGroup[] = [];
    for (const req of plan.requirements) {
      if (req.kind !== 'pool') continue;
      let g = groups.find((x) => x.key === req.electiveGroup);
      if (!g) {
        const title =
          req.electiveGroup === 'specialization' ? `${plan.specializationTitle} specialization` : GROUP_TITLES[req.electiveGroup] ?? req.group;
        g = { key: req.electiveGroup, title, pools: [] };
        groups.push(g);
      }
      const options = req.ruleOnly ? [] : poolOptions(req, catalog, plan).filter((c) => catalog.courses[c]);
      const ok = options.filter((c) => courseEligibility(catalog.courses[c], student).eligible);
      g.pools.push({
        id: req.id,
        title: req.title,
        rule: req.rule,
        count: req.count,
        ruleOnly: !!req.ruleOnly,
        onPath: !!(req.slotTerms || req.onPath),
        note: req.note,
        items: ok.map((code) => ({ code, title: catalog.courses[code].title, after: prereqSummary(catalog.courses[code], graph) })),
        hiddenCount: options.length - ok.length,
      });
    }
    return groups;
  }, [plan, graph, student]);

  const electiveCount = useMemo(
    () => new Set(electives.flatMap((g) => g.pools.flatMap((p) => p.items.map((i) => i.code)))).size,
    [electives],
  );

  const selection = useMemo((): Selection | null => {
    const id = state.sel;
    if (!id) return null;
    const node = graph.nodes.get(id);
    const course = catalog.courses[id];
    if (!node && !course) return null;
    const onPath = !!node;
    const traceGraph = onPath || !course ? graph : resolvePlan(plan, catalog, state.choices, { extraRoots: [id], terms: state.moves });
    const anc = ancestors(traceGraph, id);
    const desc = descendants(traceGraph, id);
    const ti = (t: Term) => TERMS.indexOf(t);
    const chain = [...anc]
      .map((a) => traceGraph.nodes.get(a)!)
      .filter(Boolean)
      .sort((a, b) => ti(a.term) - ti(b.term) || (a.code ?? a.id).localeCompare(b.code ?? b.id))
      .map((n) => ({
        id: n.id,
        code: n.code ?? n.title,
        title: n.title,
        term: n.term,
        status: statusOf(traceGraph, n.id, state.term),
        onPath: graph.nodes.has(n.id),
      }));
    const unlocks = traceGraph.edges
      .filter((e) => e.from === id && e.kind === 'prereq')
      .map((e) => ({ id: e.to, code: traceGraph.nodes.get(e.to)?.code ?? e.to }));
    const pathCodes = new Set(graph.nodes.keys());
    const opensElectives = [
      ...new Set(
        electives.flatMap((g) =>
          g.pools.flatMap((p) =>
            p.items
              .filter((i) => !pathCodes.has(i.code) && i.after.replace(/^After /, '').split(/, | or /).includes(id))
              .map((i) => i.code),
          ),
        ),
      ),
    ];
    const tnode = traceGraph.nodes.get(id);
    return {
      id,
      node,
      course,
      traceGraph,
      anc,
      desc,
      chain,
      unlocks,
      opensElectives,
      remaining: course ? remainingBefore(traceGraph, id, state.term).length : 0,
      term: tnode?.term,
      termComputed: tnode?.termComputed,
      status: tnode ? statusOf(traceGraph, id, state.term) : undefined,
      onPath,
    };
  }, [state.sel, state.term, state.choices, state.moves, graph, plan, electives]);

  const hiddenNote = useMemo(() => {
    const parts: string[] = [];
    const examples = graph.hidden.slice(0, 3).map((h) => h.code);
    const n = graph.hidden.length;
    if (n) {
      parts.push(
        `Hidden: ${n} course${n === 1 ? '' : 's'} whose Calendar rules exclude ${plan.program === 'bcs' ? 'BCS' : 'BMath (CS)'} students${
          examples.length ? ` (e.g. ${examples.join(', ')})` : ''
        }.`,
      );
    }
    parts.push(
      plan.specialization === 'none'
        ? 'No ECE, MTE or GENE courses: plain CS plans do not name any.'
        : 'Engineering courses appear only where your plan names them.',
    );
    return parts.join(' ');
  }, [graph, electives, plan]);

  const restrictedRequired = useMemo(() => [...graph.nodes.values()].filter((n) => n.restrictedNote), [graph]);

  const warningMap = useMemo(() => {
    const m = sameTermWarnings(graph);
    for (const n of graph.nodes.values()) {
      if (n.restrictedNote) m.set(n.id, [`Restricted: ${n.restrictedNote.join('; ')}`, ...(m.get(n.id) ?? [])]);
    }
    return m;
  }, [graph]);

  const overlapMap = useMemo(() => planOverlaps(graph, catalog), [graph]);

  const counts = useMemo(() => {
    let now = 0;
    let openNext = 0;
    let done = 0;
    for (const s of statusMap.values()) {
      if (s === 'now') now++;
      if (s === 'open') openNext++;
      if (s === 'done') done++;
    }
    return { required: graph.nodes.size, now, openNext, done };
  }, [statusMap, graph]);

  const role = (id: string): Role => {
    if (!selection) return 'none';
    if (id === selection.id) return 'sel';
    if (selection.anc.has(id)) return 'anc';
    if (selection.desc.has(id)) return 'desc';
    return 'dim';
  };

  return {
    plan,
    graph,
    byTerm: base.byTerm,
    status: (id) => statusMap.get(id) ?? 'later',
    earliest: (id) => earliestTerm(graph, catalog, id, planGraph.nodes.get(id)?.term),
    suggested: (id) => suggestedTerm(planGraph, catalog, id),
    role,
    warnings: (id) => warningMap.get(id) ?? [],
    overlaps: (id) => overlapMap.get(id) ?? [],
    minGrade: (id) => minGradeOf(graph, catalog, id),
    alsoFor: (code, reqId) => alsoCountsToward(plan, catalog, code, reqId),
    selection,
    electives,
    electiveCount,
    hiddenNote,
    restrictedRequired,
    counts,
  };
}
