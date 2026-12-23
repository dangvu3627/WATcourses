// Derives everything the views show from the URL state. Pure data; no React here except useMemo
// in useModel.
import { useMemo } from 'react';
import type { Course, CourseCode, Plan, Term } from './lib/types';
import {
  ancestors,
  descendants,
  earliestTerm,
  minGradeOf,
  type MinGrade,
  suggestedTerm,
  resolvePlan,
  statusOf,
  type GraphNode,
  type PlanGraph,
  type Status,
  sameTermWarnings,
} from './lib/graph';
import { alsoCountsToward, planOverlaps, type AlsoCounts } from './lib/overlap';
import { catalog, plans } from './data';
import type { AppState } from './urlState';

export type Role = 'sel' | 'anc' | 'desc' | 'dim' | 'none';

export interface Selection {
  id: string;
  node?: GraphNode;
  course?: Course;
  anc: Set<string>;
  desc: Set<string>;
}

export interface Model {
  plan: Plan;
  graph: PlanGraph;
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
  hiddenNote: string;
}

export function useModel(state: AppState): Model {
  const plan = plans[`${state.program}--${state.specialization}`] ?? plans['bcs--none'];

  const graph = useMemo(() => resolvePlan(plan, catalog, state.choices, { terms: state.moves }), [plan, state.choices, state.moves]);

  const planGraph = useMemo(() => resolvePlan(plan, catalog, state.choices), [plan, state.choices]);

  const statusMap = useMemo(() => {
    const m = new Map<string, Status>();
    for (const id of graph.nodes.keys()) m.set(id, statusOf(graph, id, state.term));
    return m;
  }, [graph, state.term]);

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
    return { id, node, course, anc, desc };
  }, [state.sel, state.choices, state.moves, graph, plan]);

  const hiddenNote = useMemo(() => {
    const parts: string[] = [];
    const examples = graph.hidden.slice(0, 3).map((h) => h.code);
    if (examples.length) {
      parts.push(`Prerequisite alternatives open only to other programs are left out (e.g. ${examples.join(', ')}).`);
    }
    parts.push(
      plan.specialization === 'none'
        ? 'No ECE, MTE or GENE courses: plain CS plans do not name any.'
        : 'Engineering courses appear only where your plan names them.',
    );
    return parts.join(' ');
  }, [graph, plan]);

  const warningMap = useMemo(() => {
    const m = sameTermWarnings(graph);
    for (const n of graph.nodes.values()) {
      if (n.restrictedNote) m.set(n.id, [`Restricted: ${n.restrictedNote.join('; ')}`, ...(m.get(n.id) ?? [])]);
    }
    return m;
  }, [graph]);

  const overlapMap = useMemo(() => planOverlaps(graph, catalog), [graph]);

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
    status: (id) => statusMap.get(id) ?? 'later',
    earliest: (id) => earliestTerm(graph, catalog, id, planGraph.nodes.get(id)?.term),
    suggested: (id) => suggestedTerm(planGraph, catalog, id),
    role,
    warnings: (id) => warningMap.get(id) ?? [],
    overlaps: (id) => overlapMap.get(id) ?? [],
    minGrade: (id) => minGradeOf(graph, catalog, id),
    alsoFor: (code, reqId) => alsoCountsToward(plan, catalog, code, reqId),
    selection,
    hiddenNote,
  };
}
