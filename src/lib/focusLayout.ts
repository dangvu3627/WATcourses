// The Focus view's tree: the selected course with everything it needs, everything it unlocks and
// its corequisites. The board lights these up in place and fades the rest; laneRoute draws the lines.
import type { Term } from './types';
import type { PlanGraph } from './graph';

export type FocusRole = 'sel' | 'anc' | 'desc' | 'coreq';
/** Line colour: orange to what comes first, blue to what it unlocks, yellow for corequisites. */
export type FocusTone = 'anc' | 'desc' | 'coreq';

export interface FocusNode {
  id: string;
  term: Term;
  role: FocusRole;
}

export interface FocusEdge {
  from: string;
  to: string;
  kind: 'prereq' | 'coreq';
  tone: FocusTone;
}

/**
 * The selected course's tree: its prerequisite chain (orange), what it leads to (blue) and its
 * corequisites (yellow). Prerequisite lines follow the same rule as the board: only links along the
 * chain, not shortcuts between an ancestor and a descendant. Corequisite pairs listed both ways
 * (CS 136 and CS 136L) give one line.
 */
export function focusSubgraph(
  graph: Pick<PlanGraph, 'nodes' | 'edges'>,
  sel: string,
  anc: Set<string>,
  desc: Set<string>,
): { nodes: FocusNode[]; edges: FocusEdge[] } {
  const roles = new Map<string, FocusRole>();
  if (graph.nodes.has(sel)) roles.set(sel, 'sel');
  for (const a of anc) if (graph.nodes.has(a) && !roles.has(a)) roles.set(a, 'anc');
  for (const d of desc) if (graph.nodes.has(d) && !roles.has(d)) roles.set(d, 'desc');
  for (const e of graph.edges) {
    if (e.kind !== 'coreq') continue;
    const other = e.from === sel ? e.to : e.to === sel ? e.from : null;
    if (other && other !== sel && graph.nodes.has(other) && !roles.has(other)) roles.set(other, 'coreq');
  }
  const edges: FocusEdge[] = [];
  const seen = new Set<string>();
  for (const e of graph.edges) {
    if (e.from === e.to || !roles.has(e.from) || !roles.has(e.to)) continue;
    let tone: FocusTone | null = null;
    if (e.kind === 'coreq') tone = 'coreq';
    else if ((e.to === sel || anc.has(e.to)) && anc.has(e.from)) tone = 'anc';
    else if ((e.from === sel || desc.has(e.from)) && desc.has(e.to)) tone = 'desc';
    if (!tone) continue;
    const pair = [e.from, e.to].sort().join('|');
    if (seen.has(pair)) continue;
    seen.add(pair);
    edges.push({ from: e.from, to: e.to, kind: e.kind, tone });
  }
  const nodes = [...roles].map(([id, role]) => ({ id, term: graph.nodes.get(id)!.term, role }));
  return { nodes, edges };
}
