import { describe as group, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Catalog, Plan, Term } from '../src/lib/types';
import { ancestors, descendants, resolvePlan } from '../src/lib/graph';
import { FOCUS_DEFAULTS as O, focusLayout, focusSubgraph } from '../src/lib/focusLayout';

const root = join(import.meta.dirname, '..');
const catalog: Catalog = JSON.parse(readFileSync(join(root, 'data', 'build', 'catalog.json'), 'utf8'));
const plan = (id: string): Plan => JSON.parse(readFileSync(join(root, 'data', 'plans', `${id}.json`), 'utf8'));
const graph = resolvePlan(plan('bcs--none'), catalog, {});
const tree = (id: string) => focusSubgraph(graph, id, ancestors(graph, id), descendants(graph, id));

/** No two boxes overlap, and no lane sits inside a box. */
function assertNoOverlap(lay: ReturnType<typeof focusLayout>) {
  const boxes = Object.entries(lay.pos);
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const [, a] = boxes[i];
      const [, b] = boxes[j];
      const apart = a.x + O.nodeW <= b.x || b.x + O.nodeW <= a.x || a.y + O.nodeH <= b.y || b.y + O.nodeH <= a.y;
      expect(apart, `${boxes[i][0]} / ${boxes[j][0]}`).toBe(true);
    }
  for (const r of lay.routes)
    for (const l of r.lanes)
      for (const [id, p] of boxes) {
        const inside = l.x === p.x && l.y > p.y && l.y < p.y + O.nodeH;
        expect(inside, `lane of ${r.a}->${r.b} inside ${id}`).toBe(false);
      }
}

group('focus tree', () => {
  it('holds the course, its chain, what it leads to and its corequisites', () => {
    const t = tree('CS 136');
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

  it('lays out real trees with no overlapping boxes', () => {
    for (const id of ['CS 135', 'CS 136', 'CS 341', 'MATH 135', 'STAT 230']) {
      const t = tree(id);
      const lay = focusLayout(t.nodes, t.edges);
      assertNoOverlap(lay);
      expect(Object.keys(lay.pos)).toHaveLength(t.nodes.length);
    }
  });

  it('only uses the terms in the tree, and keeps a corequisite next to its course', () => {
    const t = tree('CS 136');
    const lay = focusLayout(t.nodes, t.edges);
    expect(lay.terms[0]).toBe('1A');
    expect(lay.terms).not.toContain('4B');
    const r = lay.routes.find((x) => x.sameTerm)!;
    expect(r.adjacent).toBe(true);
    expect(lay.pos['CS 136'].x).toBe(lay.pos['CS 136L'].x);
  });

  it('routes a line that skips a term through a free lane in that column', () => {
    const nodes: { id: string; term: Term }[] = [
      { id: 'A', term: '1A' },
      { id: 'B', term: '1B' },
      { id: 'C', term: '1B' },
      { id: 'D', term: '2A' },
    ];
    const edges = [
      { from: 'A', to: 'D' },
      { from: 'A', to: 'B' },
      { from: 'C', to: 'D' },
    ];
    const lay = focusLayout(nodes, edges);
    const long = lay.routes.find((r) => r.a === 'A' && r.b === 'D')!;
    expect(long.lanes).toHaveLength(1);
    expect(long.lanes[0].x).toBe(lay.pos.B.x);
    assertNoOverlap(lay);
  });
});
