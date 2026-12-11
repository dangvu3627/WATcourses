import { describe as group, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TERMS, type Catalog, type Plan } from '../src/lib/types';
import { ancestors, descendants, resolvePlan, type PlanGraph } from '../src/lib/graph';
import { focusSubgraph } from '../src/lib/focusLayout';
import { overlaps, routeLanes, segments, type RouteGeom, type RouteNode } from '../src/lib/laneRoute';
import { focusRows } from '../src/lib/focusOrder';

const root = join(import.meta.dirname, '..');
const catalog: Catalog = JSON.parse(readFileSync(join(root, 'data', 'build', 'catalog.json'), 'utf8'));
const plan = (id: string): Plan => JSON.parse(readFileSync(join(root, 'data', 'plans', `${id}.json`), 'utf8'));
const graph = resolvePlan(plan('bcs--none'), catalog, {});
const hw = resolvePlan(plan('bcs--digital-hardware'), catalog, {});
const tree = (g: PlanGraph, id: string) => focusSubgraph(g, id, ancestors(g, id), descendants(g, id));

// The board's grid: 172px columns, 72px rows, 116 x 48 boxes.
const G: RouteGeom = {
  colLeft: (c) => 16 + c * 172,
  rowTop: (r) => 64 + r * 72,
  nodeW: 116,
  nodeH: 48,
  colPitch: 172,
  rowPitch: 72,
};

/** Board rows: in each term, the courses in catalogue order. */
function boardNodes(g: PlanGraph): RouteNode[] {
  const out: RouteNode[] = [];
  TERMS.forEach((t, c) => {
    [...g.nodes.values()]
      .filter((n) => n.term === t)
      .sort((a, b) => a.id.localeCompare(b.id))
      .forEach((n, row) => out.push({ id: n.id, col: c, row }));
  });
  return out;
}

/** Points along each segment of each line must stay out of every box (ends may touch their own). */
function assertClearOfBoxes(nodes: RouteNode[], routes: ReturnType<typeof routeLanes>) {
  for (const r of routes)
    for (const [a, b] of segments(r)) {
      const n = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 3));
      for (let i = 1; i < n; i++) {
        const x = a.x + ((b.x - a.x) * i) / n;
        const y = a.y + ((b.y - a.y) * i) / n;
        for (const box of nodes) {
          const L = G.colLeft(box.col);
          const T = G.rowTop(box.row);
          const inside = x > L + 0.5 && x < L + G.nodeW - 0.5 && y > T + 0.5 && y < T + G.nodeH - 0.5;
          expect(inside, `${r.id} runs through ${box.id}`).toBe(false);
        }
      }
    }
}

group('focus tree', () => {
  it('holds the course, its chain, what it leads to and its corequisites', () => {
    const t = tree(graph, 'CS 136');
    const role = Object.fromEntries(t.nodes.map((n) => [n.id, n.role]));
    expect(role['CS 136']).toBe('sel');
    expect(role['CS 135']).toBe('anc');
    expect(role['CS 341']).toBe('desc');
    expect(role['CS 136L']).toBe('coreq');
    // CS 136 and CS 136L list each other: one yellow line, not two.
    const co = t.edges.filter((e) => e.tone === 'coreq');
    expect(co).toHaveLength(1);
    expect([co[0].from, co[0].to].sort()).toEqual(['CS 136', 'CS 136L']);
    expect(t.edges.filter((e) => e.tone === 'anc').every((e) => role[e.from] === 'anc')).toBe(true);
    expect(t.edges.filter((e) => e.tone === 'desc').every((e) => role[e.to] === 'desc')).toBe(true);
  });
});

group('lane routing on the board', () => {
  for (const [name, g, ids] of [
    ['BCS', graph, ['CS 135', 'CS 136', 'CS 240', 'CS 341', 'MATH 135', 'STAT 230']],
    ['Digital Hardware', hw, ['CS 341', 'CS 240', 'ECE 423', 'MATH 135']],
  ] as const) {
    it(`${name}: no line runs through a box or on top of another line`, () => {
      const nodes = boardNodes(g);
      for (const id of ids) {
        const t = tree(g, id);
        const ids2 = new Set(t.nodes.map((n) => n.id));
        const routes = routeLanes(
          nodes.filter((n) => ids2.has(n.id)),
          t.edges.map((e, i) => ({ id: `${e.from}>${e.to}#${i}`, ...e })),
          G,
        );
        expect(routes).toHaveLength(t.edges.length);
        assertClearOfBoxes(nodes, routes);
        expect(overlaps(routes), id).toEqual([]);
      }
    });
  }

  it('keeps a lone line between neighbours in one row straight', () => {
    const [r] = routeLanes(
      [
        { id: 'a', col: 0, row: 2 },
        { id: 'b', col: 1, row: 2 },
      ],
      [{ id: 'e', from: 'a', to: 'b' }],
      G,
    );
    expect(r.points).toHaveLength(2);
    expect(r.points[0].y).toBe(r.points[1].y);
  });

  it('takes a line that skips terms along a row gap, never through the boxes it passes', () => {
    const nodes = [
      { id: 'a', col: 0, row: 0 },
      { id: 'x', col: 1, row: 0 },
      { id: 'y', col: 1, row: 1 },
      { id: 'b', col: 2, row: 1 },
    ];
    const [r] = routeLanes(nodes, [{ id: 'e', from: 'a', to: 'b' }], G);
    const gapMid = G.rowTop(0) + G.nodeH + (G.rowPitch - G.nodeH) / 2;
    expect(r.points.some((p) => Math.abs(p.y - gapMid) <= 12)).toBe(true);
    assertClearOfBoxes(nodes, [r]);
  });

  it('gives lines that share a box side their own ports', () => {
    const routes = routeLanes(
      [
        { id: 'a', col: 0, row: 1 },
        { id: 'b', col: 1, row: 0 },
        { id: 'c', col: 1, row: 1 },
        { id: 'd', col: 1, row: 2 },
      ],
      ['b', 'c', 'd'].map((t) => ({ id: t, from: 'a', to: t })),
      G,
    );
    const starts = routes.map((r) => r.points[0].y);
    expect(new Set(starts).size).toBe(3);
    expect(overlaps(routes)).toEqual([]);
  });
});

group('focus reorder (trial)', () => {
  it('moves the tree to the top of each column and keeps everything else in order', () => {
    const nodes = [
      { id: 'p', col: 0, row: 0 },
      { id: 'q', col: 0, row: 1 },
      { id: 'r', col: 0, row: 2 },
      { id: 's', col: 1, row: 0 },
      { id: 't', col: 1, row: 1 },
    ];
    const rows = focusRows(nodes, new Set(['r', 't']), [{ from: 'r', to: 't' }]);
    expect(rows).toEqual({ r: 0, p: 1, q: 2, t: 0, s: 1 });
  });

  it('keeps the clicked course on its own row', () => {
    const nodes = [
      { id: 'p', col: 0, row: 0 },
      { id: 'q', col: 0, row: 1 },
      { id: 'r', col: 0, row: 2 },
      { id: 's', col: 1, row: 0 },
      { id: 't', col: 1, row: 1 },
    ];
    const rows = focusRows(nodes, new Set(['r', 't']), [{ from: 'r', to: 't' }], [], 'r');
    expect(rows.r).toBe(2);
    expect(rows.t).toBe(0);
  });
});
