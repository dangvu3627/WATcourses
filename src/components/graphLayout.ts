// Layout of the term graph: where each course box goes and how each line is routed.
// ELK's layered layout keeps terms in order (one partition per term) and routes every line as
// orthogonal segments: each line gets its own track between columns and its own lane past the
// boxes it skips, so lines don't overlap each other or run behind boxes.
import ELK from "elkjs/lib/elk.bundled.js";
import { TERMS } from "../lib/types";
import type { PlanGraph } from "../lib/graph";

export const NODE_W = 116;
export const NODE_H = 48;
export const PAD = 16;
export const TOP = 52;
export const BAND_PAD = 12;
const COL_W = 156;
const ROW_H = 62;
/** Width given to a term with no courses, so there is still a column to drop into. */
const EMPTY_W = NODE_W;
const BAND_GAP = 20;

export interface Pt {
  x: number;
  y: number;
}

export interface Layout {
  pos: Record<string, Pt>;
  /** Routed lines by edge index in graph.edges; missing means "draw a plain curve". */
  routes: Record<number, Pt[]>;
  /** Column band for each term: left edge and width. */
  bands: { x: number; w: number }[];
  width: number;
  height: number;
  /** True once ELK has routed the lines. */
  routed?: boolean;
}

/** Index of the term column nearest to a box whose left edge is at x. */
export function colAt(layout: Layout, x: number): number {
  const cx = x + NODE_W / 2;
  let best = 0;
  let dist = Infinity;
  layout.bands.forEach((b, i) => {
    const d = cx < b.x ? b.x - cx : cx > b.x + b.w ? cx - b.x - b.w : 0;
    if (d < dist) {
      dist = d;
      best = i;
    }
  });
  return best;
}

/** Quick layout used until ELK answers: a grid, rows ordered by prerequisites' rows. */
export function gridLayout(graph: PlanGraph): Layout {
  const row: Record<string, number> = {};
  let maxRows = 0;
  for (const t of TERMS) {
    const col = [...graph.nodes.values()].filter((n) => n.term === t);
    const score = (id: string) => {
      const pre = graph.edges.filter((e) => e.to === id && row[e.from] !== undefined).map((e) => row[e.from]);
      return pre.length ? pre.reduce((a, b) => a + b, 0) / pre.length : 1e6;
    };
    col
      .map((n) => ({ id: n.id, s: score(n.id) }))
      .sort((a, b) => a.s - b.s)
      .forEach((n, i) => (row[n.id] = i));
    maxRows = Math.max(maxRows, col.length);
  }
  const pos: Record<string, Pt> = {};
  for (const n of graph.nodes.values()) {
    pos[n.id] = { x: PAD + BAND_PAD + TERMS.indexOf(n.term) * COL_W, y: TOP + row[n.id] * ROW_H };
  }
  const bands = TERMS.map((_, i) => ({ x: PAD + i * COL_W, w: NODE_W + BAND_PAD * 2 }));
  const last = bands[bands.length - 1];
  return { pos, routes: {}, bands, width: last.x + last.w + PAD, height: TOP + (maxRows + 1) * ROW_H };
}

const elk = new ELK();

export async function elkLayout(graph: PlanGraph): Promise<Layout> {
  const ids = [...graph.nodes.keys()];
  const termOf = (id: string) => TERMS.indexOf(graph.nodes.get(id)!.term);
  const res = await elk.layout({
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.partitioning.activate": "true",
      // One graph, so boxes with no lines (open slots) still sit in their term column.
      "elk.separateConnectedComponents": "false",
      "elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
      "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      "elk.layered.mergeEdges": "false",
      "elk.spacing.nodeNode": "14",
      "elk.spacing.edgeEdge": "7",
      "elk.spacing.edgeNode": "10",
      "elk.layered.spacing.nodeNodeBetweenLayers": String(BAND_PAD * 2 + BAND_GAP),
      "elk.layered.spacing.edgeNodeBetweenLayers": "12",
      "elk.layered.spacing.edgeEdgeBetweenLayers": "7",
      "elk.padding": "[top=0,left=0,bottom=0,right=0]",
    },
    children: ids.map((id) => ({
      id,
      width: NODE_W,
      height: NODE_H,
      layoutOptions: { "elk.partitioning.partition": String(termOf(id)) },
    })),
    edges: graph.edges.flatMap((e, i) => (e.from === e.to ? [] : [{ id: `e${i}`, sources: [e.from], targets: [e.to] }])),
  });

  const raw: Record<string, Pt> = {};
  for (const c of res.children ?? []) raw[c.id] = { x: c.x ?? 0, y: c.y ?? 0 };

  // Column extents from the boxes in each term (a term with a corequisite pair may span two
  // ELK layers). Terms with no boxes get room inserted before the next column.
  const ext = TERMS.map((_, t) => {
    const xs = ids.filter((id) => termOf(id) === t).map((id) => raw[id].x);
    return xs.length ? { min: Math.min(...xs), max: Math.max(...xs) + NODE_W } : null;
  });
  const insertW = EMPTY_W + BAND_PAD * 2 + BAND_GAP;
  // An empty term pushes everything from the next column on to the right.
  const inserts = TERMS.flatMap((_, t) => {
    if (ext[t]) return [];
    const next = ext.slice(t + 1).find(Boolean);
    return next ? [next.min - 0.5] : [];
  });
  const ox = PAD + BAND_PAD;
  const shiftX = (x: number) => ox + x + inserts.filter((at) => x > at).length * insertW;
  const map = (p: Pt): Pt => ({ x: shiftX(p.x), y: TOP + p.y });

  const pos: Record<string, Pt> = {};
  for (const id of ids) pos[id] = map(raw[id]);

  const routes: Record<number, Pt[]> = {};
  type Section = { startPoint: Pt; endPoint: Pt; bendPoints?: Pt[] };
  for (const e of (res.edges ?? []) as { id: string; sections?: Section[] }[]) {
    const s = e.sections?.[0];
    if (!s) continue;
    routes[Number(e.id.slice(1))] = [s.startPoint, ...(s.bendPoints ?? []), s.endPoint].map(map);
  }

  const bands: { x: number; w: number }[] = [];
  TERMS.forEach((_, t) => {
    const x = ext[t];
    const prev = bands[t - 1];
    if (x) bands.push({ x: shiftX(x.min) - BAND_PAD, w: x.max - x.min + BAND_PAD * 2 });
    else bands.push({ x: prev ? prev.x + prev.w + BAND_GAP : PAD, w: EMPTY_W + BAND_PAD * 2 });
  });
  const maxY = Math.max(0, ...ids.map((id) => pos[id].y + NODE_H), ...Object.values(routes).flat().map((p) => p.y));
  const last = bands[bands.length - 1];
  return { pos, routes, bands, width: last.x + last.w + PAD, height: maxY + ROW_H + 8, routed: true };
}

/** SVG path through orthogonal points with small rounded corners. */
export function roundedPath(points: Pt[], r = 6): string {
  if (points.length < 2) return "";
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i - 1];
    const c = points[i];
    const n = points[i + 1];
    const r1 = Math.min(r, Math.hypot(c.x - p.x, c.y - p.y) / 2, Math.hypot(n.x - c.x, n.y - c.y) / 2);
    const a = { x: c.x - Math.sign(c.x - p.x) * r1, y: c.y - Math.sign(c.y - p.y) * r1 };
    const b = { x: c.x + Math.sign(n.x - c.x) * r1, y: c.y + Math.sign(n.y - c.y) * r1 };
    d += ` L ${a.x} ${a.y} Q ${c.x} ${c.y} ${b.x} ${b.y}`;
  }
  const z = points[points.length - 1];
  return d + ` L ${z.x} ${z.y}`;
}
