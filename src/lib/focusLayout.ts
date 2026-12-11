// Layout for the focus view: the selected course with everything it needs and everything it
// unlocks, drawn on its own layer. Columns are terms (only the terms that appear); the order inside
// each column keeps lines from crossing where it can, and lines that skip a term pass through an
// empty lane in each column they cross, so no line ever runs through a box.
import { TERMS, type Term } from './types';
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

export interface FocusOptions {
  nodeW: number;
  nodeH: number;
  /** Horizontal space between term columns, where the lines run. */
  colGap: number;
  /** Vertical space between two boxes. */
  rowGap: number;
  /** Height kept free for a line crossing a column. */
  laneH: number;
  /** Show every term, so a course can be dragged to any of them; empty terms get this width. */
  allTerms?: boolean;
  emptyW?: number;
}

export const FOCUS_DEFAULTS: FocusOptions = { nodeW: 116, nodeH: 48, colGap: 68, rowGap: 16, laneH: 10 };

export interface FocusRoute<E> {
  edge: E;
  /** Left-to-right endpoints (for a same-term line: top to bottom). */
  a: string;
  b: string;
  /** Both ends in the same term. */
  sameTerm: boolean;
  /** Same term and next to each other: a short vertical line. */
  adjacent: boolean;
  /** Centre of the free lane in each column the line crosses, from a to b. */
  lanes: { x: number; y: number }[];
}

export interface FocusLayout<E> {
  /** Columns: the terms in the tree, or all eight with allTerms. */
  terms: Term[];
  colX: number[];
  /** Width of each column (narrower for an empty term). */
  colW: number[];
  pos: Record<string, { x: number; y: number }>;
  routes: FocusRoute<E>[];
  width: number;
  height: number;
}

interface Item {
  id: string;
  h: number;
  dummy: boolean;
}

/**
 * Positions for the focus view. Nodes are given in the order to start from (the caller passes the
 * board's order, so the tree looks familiar); edges between nodes that share a term are kept next
 * to each other where possible.
 */
export function focusLayout<E extends { from: string; to: string }>(
  nodes: { id: string; term: Term }[],
  edges: E[],
  opt: FocusOptions = FOCUS_DEFAULTS,
): FocusLayout<E> {
  // Layers are the terms that hold a course; with allTerms the empty ones are drawn as narrow
  // columns between them, and lines simply cross those.
  const terms = TERMS.filter((t) => nodes.some((n) => n.term === t));
  const layerOf = new Map(nodes.map((n) => [n.id, terms.indexOf(n.term)]));
  const layers: Item[][] = terms.map(() => []);
  for (const n of nodes) layers[layerOf.get(n.id)!].push({ id: n.id, h: opt.nodeH, dummy: false });

  // Segments between neighbouring columns; a line that skips columns gets a lane item in each.
  const segs: [string, string][] = [];
  const chains: { edge: E; a: string; b: string; lanes: string[] }[] = [];
  const same: { edge: E; a: string; b: string }[] = [];
  edges.forEach((edge, ei) => {
    if (!layerOf.has(edge.from) || !layerOf.has(edge.to)) return;
    let a = edge.from;
    let b = edge.to;
    if (layerOf.get(a)! > layerOf.get(b)!) [a, b] = [b, a];
    const la = layerOf.get(a)!;
    const lb = layerOf.get(b)!;
    if (la === lb) {
      same.push({ edge, a, b });
      return;
    }
    const lanes: string[] = [];
    let prev = a;
    for (let l = la + 1; l < lb; l++) {
      const id = `lane:${ei}:${l}`;
      layers[l].push({ id, h: opt.laneH, dummy: true });
      lanes.push(id);
      segs.push([prev, id]);
      prev = id;
    }
    segs.push([prev, b]);
    chains.push({ edge, a, b, lanes });
  });

  const layerIndex = new Map<string, number>();
  layers.forEach((items, l) => items.forEach((it) => layerIndex.set(it.id, l)));
  const preds = new Map<string, string[]>();
  const succs = new Map<string, string[]>();
  for (const [u, v] of segs) {
    (succs.get(u) ?? succs.set(u, []).get(u)!).push(v);
    (preds.get(v) ?? preds.set(v, []).get(v)!).push(u);
  }

  // Order inside columns: barycentre sweeps, keeping the order with the fewest crossings.
  const index = new Map<string, number>();
  const reindex = () => layers.forEach((items) => items.forEach((it, i) => index.set(it.id, i)));
  reindex();
  const crossings = () => {
    let n = 0;
    for (let i = 0; i < segs.length; i++)
      for (let j = i + 1; j < segs.length; j++) {
        const [u1, v1] = segs[i];
        const [u2, v2] = segs[j];
        if (layerIndex.get(u1) !== layerIndex.get(u2)) continue;
        const du = index.get(u1)! - index.get(u2)!;
        const dv = index.get(v1)! - index.get(v2)!;
        if (du * dv < 0) n++;
      }
    return n;
  };
  let best = layers.map((l) => [...l]);
  let bestN = crossings();
  for (let iter = 0; iter < 12 && bestN > 0; iter++) {
    const down = iter % 2 === 0;
    const order = down ? layers.map((_, l) => l) : layers.map((_, l) => layers.length - 1 - l);
    for (const l of order) {
      const from = down ? preds : succs;
      const scored = layers[l].map((it, i) => {
        const ns = from.get(it.id) ?? [];
        return { it, b: ns.length ? ns.reduce((s, n) => s + index.get(n)!, 0) / ns.length : i, i };
      });
      scored.sort((x, y) => x.b - y.b || x.i - y.i);
      layers[l] = scored.map((s) => s.it);
      layers[l].forEach((it, i) => index.set(it.id, i));
    }
    const n = crossings();
    if (n < bestN) {
      bestN = n;
      best = layers.map((l) => [...l]);
    }
  }
  best.forEach((l, i) => (layers[i] = l));

  // Same-term partners (a course and its corequisite) sit next to each other.
  for (const { a, b } of same) {
    const items = layers[layerOf.get(a)!];
    const ia = items.findIndex((it) => it.id === a);
    const ib = items.findIndex((it) => it.id === b);
    if (Math.abs(ia - ib) === 1) continue;
    const [moved] = items.splice(ib, 1);
    items.splice(items.findIndex((it) => it.id === a) + 1, 0, moved);
  }
  reindex();

  // Heights: each item sits as close to the average of its neighbours as the order allows
  // (isotonic regression per column), sweeping a few times.
  const center = new Map<string, number>();
  const sep = (p: Item, q: Item) => p.h / 2 + q.h / 2 + (p.dummy || q.dummy ? opt.rowGap / 2 : opt.rowGap);
  for (const items of layers) {
    let y = 0;
    items.forEach((it, i) => {
      if (i) y += sep(items[i - 1], it);
      center.set(it.id, y);
    });
  }
  for (let iter = 0; iter < 10; iter++) {
    const order = iter % 2 === 0 ? layers.map((_, l) => l) : layers.map((_, l) => layers.length - 1 - l);
    for (const l of order) {
      const items = layers[l];
      const offs: number[] = [];
      items.forEach((it, i) => offs.push(i ? offs[i - 1] + sep(items[i - 1], it) : 0));
      const want = items.map((it) => {
        const ns = [...(preds.get(it.id) ?? []), ...(succs.get(it.id) ?? [])];
        return ns.length ? ns.reduce((s, n) => s + center.get(n)!, 0) / ns.length : center.get(it.id)!;
      });
      // Pool-adjacent-violators on want - offset: the result is non-decreasing, so spacing holds.
      const blocks: { sum: number; n: number }[] = [];
      for (let i = 0; i < items.length; i++) {
        blocks.push({ sum: want[i] - offs[i], n: 1 });
        while (blocks.length > 1) {
          const q = blocks[blocks.length - 1];
          const p = blocks[blocks.length - 2];
          if (p.sum / p.n <= q.sum / q.n) break;
          blocks.pop();
          p.sum += q.sum;
          p.n += q.n;
        }
      }
      let i = 0;
      for (const blk of blocks) for (let k = 0; k < blk.n; k++, i++) center.set(items[i].id, blk.sum / blk.n + offs[i]);
    }
  }

  let top = Infinity;
  let bottom = -Infinity;
  for (const items of layers)
    for (const it of items) {
      top = Math.min(top, center.get(it.id)! - it.h / 2);
      bottom = Math.max(bottom, center.get(it.id)! + it.h / 2);
    }
  if (!Number.isFinite(top)) top = bottom = 0;
  const cols = opt.allTerms ? [...TERMS] : terms;
  const colW = cols.map((t) => (terms.includes(t) ? opt.nodeW : (opt.emptyW ?? opt.nodeW)));
  const colsX: number[] = [];
  cols.forEach((_, i) => colsX.push(i ? colsX[i - 1] + colW[i - 1] + opt.colGap : 0));
  /** x of a layer (an occupied term). */
  const colX = terms.map((t) => colsX[cols.indexOf(t)]);
  const pos: Record<string, { x: number; y: number }> = {};
  for (const n of nodes)
    pos[n.id] = { x: colX[layerOf.get(n.id)!], y: Math.round(center.get(n.id)! - opt.nodeH / 2 - top) };

  const routes: FocusRoute<E>[] = [
    ...chains.map((c) => ({
      edge: c.edge,
      a: c.a,
      b: c.b,
      sameTerm: false,
      adjacent: false,
      lanes: c.lanes.map((id) => ({ x: colX[layerIndex.get(id)!], y: Math.round(center.get(id)! - top) })),
    })),
    ...same.map((s) => {
      const ia = index.get(s.a)!;
      const ib = index.get(s.b)!;
      const [a, b] = ia < ib ? [s.a, s.b] : [s.b, s.a];
      return { edge: s.edge, a, b, sameTerm: true, adjacent: Math.abs(ia - ib) === 1, lanes: [] };
    }),
  ];
  return {
    terms: cols,
    colX: colsX,
    colW,
    pos,
    routes,
    width: colsX.length ? colsX[colsX.length - 1] + colW[colW.length - 1] : 0,
    height: Math.round(bottom - top),
  };
}

/**
 * The column a dragged box is over: the one whose span (half a gap either side) holds the box's
 * centre, else the nearest. colX/colW as returned by focusLayout.
 */
export function columnAt(colX: number[], colW: number[], centerX: number): number {
  let best = 0;
  let bestD = Infinity;
  colX.forEach((x, i) => {
    const d = centerX < x ? x - centerX : centerX > x + colW[i] ? centerX - x - colW[i] : 0;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}
