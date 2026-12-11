// Line routing for the Focus view on the board. Boxes sit on a grid (term columns, rows), and no
// box moves: every line runs in the free space between them. A line leaves the right side of the
// earlier course and enters the left side of the later one, each at its own port on that side; it
// turns into its own vertical lane in the gap between two columns, and a line that skips terms
// crosses them along a row gap, on its own track. Corners are rounded, so it still reads as a curve.

export interface RouteGeom {
  /** x of the left edge of a box in a column. */
  colLeft: (col: number) => number;
  /** y of the top edge of a box in a row. */
  rowTop: (row: number) => number;
  nodeW: number;
  nodeH: number;
  /** Column pitch and row pitch (box plus the gap after it). */
  colPitch: number;
  rowPitch: number;
}

export interface RouteNode {
  id: string;
  col: number;
  row: number;
}

export interface RouteEdge {
  id: string;
  from: string;
  to: string;
}

export interface Pt {
  x: number;
  y: number;
}

export interface Routed {
  id: string;
  points: Pt[];
  d: string;
}

/** Spacing of ports on a box side, of lanes in a column gap and of tracks in a row gap. */
const PORT = 8;
const LANE = 6;
const TRACK = 5;
/** Lanes keep this far from the boxes on either side, so the corners have room. */
const LANE_MARGIN = 10;
/** Two segments in one lane or track need this much free space between them. */
const CLEAR = 6;
const RADIUS = 14;

type Kind = 'straight' | 'adjacent' | 'long' | 'stack' | 'loop';

interface Plan {
  e: RouteEdge;
  a: RouteNode;
  b: RouteNode;
  kind: Kind;
  ys: number;
  yt: number;
  /** Row gap and track offset for a long line. */
  gap?: number;
  track?: number;
  x1?: number;
  x2?: number;
}

/**
 * Ports on one side of a box: lines sorted by where their other end is, spread around the middle.
 * Out-ports (right side) sit on a grid through the middle, in-ports (left side) on the same grid
 * shifted half a step, so a line leaving one box never shares a height with a line entering the
 * box facing it across the gap.
 */
function spread(n: number, centre: number, shift: number, room: number): number[] {
  const step = Math.min(PORT, n > 1 ? room / n : PORT);
  const first = -Math.floor(n / 2);
  return Array.from({ length: n }, (_, k) => centre + (first + k) * step + (shift ? step / 2 : 0));
}

export function routeLanes(nodes: RouteNode[], edges: RouteEdge[], g: RouteGeom): Routed[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const mid = (n: RouteNode) => g.rowTop(n.row) + g.nodeH / 2;
  const plans: Plan[] = [];
  for (const e of edges) {
    let a = byId.get(e.from);
    let b = byId.get(e.to);
    if (!a || !b || a === b) continue;
    if (a.col > b.col || (a.col === b.col && a.row > b.row)) [a, b] = [b, a];
    const kind: Kind =
      a.col === b.col ? (b.row - a.row === 1 ? 'stack' : 'loop') : b.col - a.col === 1 ? 'adjacent' : 'long';
    plans.push({ e, a, b, kind, ys: mid(a), yt: mid(b) });
  }

  // Ports. Right side: lines to later columns and same-column loops; left side: lines from earlier.
  const right = new Map<string, { p: Plan; end: 'a' | 'b'; other: number }[]>();
  const left = new Map<string, { p: Plan; other: number }[]>();
  const push = <K, T>(m: Map<K, T[]>, k: K, v: T) => (m.get(k) ?? m.set(k, []).get(k)!).push(v);
  for (const p of plans) {
    if (p.kind === 'stack') continue;
    if (p.kind === 'loop') {
      push(right, p.a.id, { p, end: 'a', other: mid(p.b) });
      push(right, p.b.id, { p, end: 'b', other: mid(p.a) });
    } else {
      push(right, p.a.id, { p, end: 'a', other: mid(p.b) + p.b.col * 0.01 });
      push(left, p.b.id, { p, other: mid(p.a) - p.a.col * 0.01 });
    }
  }
  const room = g.nodeH - 12;
  for (const [id, list] of right) {
    list.sort((x, y) => x.other - y.other);
    const ys = spread(list.length, mid(byId.get(id)!), 0, room);
    list.forEach((s, i) => (s.end === 'a' ? (s.p.ys = ys[i]) : (s.p.yt = ys[i])));
  }
  for (const [id, list] of left) {
    list.sort((x, y) => x.other - y.other);
    const ys = spread(list.length, mid(byId.get(id)!), 1, room);
    list.forEach((s, i) => (s.p.yt = ys[i]));
  }
  // A lone line between neighbours in the same row stays perfectly straight.
  for (const p of plans) {
    if (p.kind !== 'adjacent' || p.a.row !== p.b.row) continue;
    if (right.get(p.a.id)!.length === 1 && left.get(p.b.id)!.length === 1) {
      p.ys = p.yt = mid(p.a);
      p.kind = 'straight';
    }
  }

  // Tracks along row gaps for lines that skip a term: the gap that keeps the line shortest, on a
  // track no other line uses over the same columns.
  const gapH = g.rowPitch - g.nodeH;
  const slots: number[] = [0];
  for (let k = 1; k * TRACK <= gapH / 2 - 2; k++) slots.push(-k * TRACK, k * TRACK);
  const gapY = (k: number) => g.rowTop(k) + g.nodeH + gapH / 2;
  const used = new Map<string, [number, number][]>();
  const longs = plans.filter((p) => p.kind === 'long').sort((x, y) => y.b.col - y.a.col - (x.b.col - x.a.col));
  const maxRow = Math.max(0, ...nodes.map((n) => n.row));
  for (const p of longs) {
    const span: [number, number] = [p.a.col, p.b.col - 1];
    const gaps = Array.from({ length: maxRow + 2 }, (_, k) => k - 1)
      .filter((k) => k >= 0)
      .map((k) => ({ k, cost: Math.abs(p.ys - gapY(k)) + Math.abs(gapY(k) - p.yt) }))
      .sort((x, y) => x.cost - y.cost);
    let chosen: { k: number; s: number } | null = null;
    for (const { k } of gaps) {
      for (const s of slots) {
        const taken = used.get(`${k}:${s}`) ?? [];
        if (taken.every(([lo, hi]) => span[1] < lo || span[0] > hi)) {
          chosen = { k, s };
          break;
        }
      }
      if (chosen) break;
    }
    chosen ??= { k: gaps[0].k, s: 0 };
    push(used, `${chosen.k}:${chosen.s}`, span);
    p.gap = chosen.k;
    p.track = gapY(chosen.k) + chosen.s;
  }

  // Vertical lanes in each column gap. A line leaving a box keeps to the left of the gap, a line
  // entering one to the right, and a line between neighbouring columns takes the middle.
  interface Seg {
    p: Plan;
    which: 'x1' | 'x2';
    lo: number;
    hi: number;
    pref: 'exit' | 'entry' | 'mid';
  }
  const gutters = new Map<number, Seg[]>();
  const seg = (col: number, s: Seg) => s.hi - s.lo > 0.5 && push(gutters, col, s);
  for (const p of plans) {
    const span = (y1: number, y2: number) => ({ lo: Math.min(y1, y2), hi: Math.max(y1, y2) });
    if (p.kind === 'adjacent') seg(p.a.col, { p, which: 'x1', ...span(p.ys, p.yt), pref: 'mid' });
    else if (p.kind === 'loop') seg(p.a.col, { p, which: 'x1', ...span(p.ys, p.yt), pref: 'exit' });
    else if (p.kind === 'long') {
      seg(p.a.col, { p, which: 'x1', ...span(p.ys, p.track!), pref: 'exit' });
      seg(p.b.col - 1, { p, which: 'x2', ...span(p.track!, p.yt), pref: 'entry' });
    }
  }
  for (const [col, list] of gutters) {
    const lo = g.colLeft(col) + g.nodeW + LANE_MARGIN;
    const hi = g.colLeft(col) + g.colPitch - LANE_MARGIN;
    const n = Math.max(1, Math.floor((hi - lo) / LANE) + 1);
    const laneX = (i: number) => lo + i * LANE + (hi - lo - (n - 1) * LANE) / 2;
    const taken: [number, number][][] = Array.from({ length: n }, () => []);
    list.sort((x, y) => y.hi - y.lo - (x.hi - x.lo));
    for (const s of list) {
      const pref = s.pref === 'exit' ? 0 : s.pref === 'entry' ? n - 1 : Math.floor((n - 1) / 2);
      const order = Array.from({ length: n }, (_, i) => i).sort(
        (x, y) => Math.abs(x - pref) - Math.abs(y - pref) || (s.pref === 'entry' ? y - x : x - y),
      );
      const free = (i: number) => taken[i].every(([a, b]) => s.hi + CLEAR <= a || s.lo - CLEAR >= b);
      const lane = order.find(free) ?? order[0];
      taken[lane].push([s.lo, s.hi]);
      s.p[s.which] = laneX(lane);
    }
  }

  return plans.map((p) => {
    const aR = g.colLeft(p.a.col) + g.nodeW;
    const bL = g.colLeft(p.b.col);
    const bR = bL + g.nodeW;
    let pts: Pt[];
    switch (p.kind) {
      case 'straight':
        pts = [{ x: aR, y: p.ys }, { x: bL, y: p.yt }];
        break;
      case 'stack': {
        const cx = g.colLeft(p.a.col) + g.nodeW / 2;
        pts = [{ x: cx, y: g.rowTop(p.a.row) + g.nodeH }, { x: cx, y: g.rowTop(p.b.row) }];
        break;
      }
      case 'loop':
        pts = [{ x: aR, y: p.ys }, { x: p.x1!, y: p.ys }, { x: p.x1!, y: p.yt }, { x: bR, y: p.yt }];
        break;
      case 'adjacent':
        pts = [{ x: aR, y: p.ys }, { x: p.x1 ?? (aR + bL) / 2, y: p.ys }, { x: p.x1 ?? (aR + bL) / 2, y: p.yt }, { x: bL, y: p.yt }];
        break;
      default:
        pts = [
          { x: aR, y: p.ys },
          { x: p.x1 ?? aR + LANE_MARGIN, y: p.ys },
          { x: p.x1 ?? aR + LANE_MARGIN, y: p.track! },
          { x: p.x2 ?? bL - LANE_MARGIN, y: p.track! },
          { x: p.x2 ?? bL - LANE_MARGIN, y: p.yt },
          { x: bL, y: p.yt },
        ];
    }
    pts = simplify(pts);
    return { id: p.e.id, points: pts, d: roundedPath(pts, RADIUS) };
  });
}

/** Drop repeated points and middle points on a straight run. */
function simplify(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - p.x) < 0.5 && Math.abs(last.y - p.y) < 0.5) continue;
    if (out.length >= 2) {
      const a = out[out.length - 2];
      const b = last;
      if ((Math.abs(a.x - b.x) < 0.5 && Math.abs(b.x - p.x) < 0.5) || (Math.abs(a.y - b.y) < 0.5 && Math.abs(b.y - p.y) < 0.5)) {
        out[out.length - 1] = p;
        continue;
      }
    }
    out.push(p);
  }
  return out;
}

/** SVG path through the points, each corner rounded with a radius that fits both its sides. */
export function roundedPath(pts: Pt[], radius: number): string {
  if (!pts.length) return '';
  let d = `M${r1(pts[0].x)},${r1(pts[0].y)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, p, b] = [pts[i - 1], pts[i], pts[i + 1]];
    const la = Math.hypot(p.x - a.x, p.y - a.y);
    const lb = Math.hypot(b.x - p.x, b.y - p.y);
    // A segment that starts or ends at a box has no other corner to share its length with.
    const r = Math.min(radius, i === 1 ? la : la / 2, i === pts.length - 2 ? lb : lb / 2);
    const s = { x: p.x - ((p.x - a.x) / la) * r, y: p.y - ((p.y - a.y) / la) * r };
    const e = { x: p.x + ((b.x - p.x) / lb) * r, y: p.y + ((b.y - p.y) / lb) * r };
    d += ` L${r1(s.x)},${r1(s.y)} Q${r1(p.x)},${r1(p.y)} ${r1(e.x)},${r1(e.y)}`;
  }
  const z = pts[pts.length - 1];
  return d + ` L${r1(z.x)},${r1(z.y)}`;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Segments of a routed line (straight runs between its corners), for checks and tests. */
export function segments(r: Routed): [Pt, Pt][] {
  return r.points.slice(1).map((p, i) => [r.points[i], p] as [Pt, Pt]);
}

/**
 * Pairs of lines that run on top of each other: parallel segments closer than `gap` that share
 * more than `len` of their length. The router aims for none.
 */
export function overlaps(routes: Routed[], gap = 3, len = 20): [string, string][] {
  const out: [string, string][] = [];
  for (let i = 0; i < routes.length; i++)
    for (let j = i + 1; j < routes.length; j++) {
      let hit = false;
      for (const [a1, a2] of segments(routes[i])) {
        for (const [b1, b2] of segments(routes[j])) {
          const hA = Math.abs(a1.y - a2.y) < 0.5;
          const hB = Math.abs(b1.y - b2.y) < 0.5;
          const vA = Math.abs(a1.x - a2.x) < 0.5;
          const vB = Math.abs(b1.x - b2.x) < 0.5;
          if (hA && hB && Math.abs(a1.y - b1.y) < gap) {
            const o = Math.min(Math.max(a1.x, a2.x), Math.max(b1.x, b2.x)) - Math.max(Math.min(a1.x, a2.x), Math.min(b1.x, b2.x));
            if (o > len) hit = true;
          }
          if (vA && vB && Math.abs(a1.x - b1.x) < gap) {
            const o = Math.min(Math.max(a1.y, a2.y), Math.max(b1.y, b2.y)) - Math.max(Math.min(a1.y, a2.y), Math.min(b1.y, b2.y));
            if (o > len) hit = true;
          }
        }
      }
      if (hit) out.push([routes[i].id, routes[j].id]);
    }
  return out;
}
