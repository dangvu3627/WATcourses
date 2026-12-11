import { describe, expect, it } from 'vitest';
import { resolveDrop, shortProblem } from '../src/lib/drop';
import { columnAt, focusLayout } from '../src/lib/focusLayout';
import type { Term } from '../src/lib/types';

const size = { w: 116, h: 48 };
const terms: Record<string, Term> = { A: '1A', B: '1B', C: '2A' };
const termOf = (id: string) => terms[id];
// Columns 156 apart: x 0 is 1A, 156 is 1B, 312 is 2A.
const termAt = (x: number): Term => (['1A', '1B', '2A', '2B'] as Term[])[Math.max(0, Math.round(x / 156))];
const boxes = [
  { id: 'A', x: 0, y: 0 },
  { id: 'B', x: 156, y: 0 },
  { id: 'C', x: 312, y: 62 },
];

describe('resolveDrop', () => {
  it('moves to the term under the box', () => {
    expect(resolveDrop({ id: 'A', at: { x: 160, y: 200 }, boxes, size, termAt, termOf })).toEqual({ term: '1B', target: undefined });
  });
  it('swaps when dropped on a course in another term', () => {
    const d = resolveDrop({ id: 'A', at: { x: 315, y: 70 }, boxes, size, termAt, termOf });
    expect(d?.swapWith).toBe('C');
    expect(d?.term).toBe('2A');
  });
  it('does nothing when dropped back in its own term', () => {
    expect(resolveDrop({ id: 'B', at: { x: 150, y: 300 }, boxes, size, termAt, termOf })).toBeNull();
  });
});

describe('columnAt', () => {
  it('picks the column holding the centre, else the nearest', () => {
    const colX = [0, 184, 322];
    const colW = [116, 70, 116];
    expect(columnAt(colX, colW, 58)).toBe(0);
    expect(columnAt(colX, colW, 220)).toBe(1);
    expect(columnAt(colX, colW, 290)).toBe(2);
    expect(columnAt(colX, colW, 2000)).toBe(2);
  });
});

describe('focusLayout with allTerms', () => {
  it('has all eight columns, narrow where the tree has nothing', () => {
    const lay = focusLayout(
      [
        { id: 'a', term: '1A' },
        { id: 'b', term: '2B' },
      ],
      [{ from: 'a', to: 'b' }],
      { nodeW: 116, nodeH: 48, colGap: 68, rowGap: 16, laneH: 10, allTerms: true, emptyW: 70 },
    );
    expect(lay.terms).toEqual(['1A', '1B', '2A', '2B', '3A', '3B', '4A', '4B']);
    expect(lay.colW[0]).toBe(116);
    expect(lay.colW[1]).toBe(70);
    expect(lay.pos.b.x).toBe(lay.colX[3]);
    // Increasing, never overlapping.
    for (let i = 1; i < 8; i++) expect(lay.colX[i]).toBeGreaterThanOrEqual(lay.colX[i - 1] + lay.colW[i - 1]);
  });
});

describe('shortProblem', () => {
  it('keeps the first clause of a refusal', () => {
    expect(shortProblem('CS 341 needs CS 240 first, but CS 240 would be in 2B and CS 341 in 1A.')).toBe('CS 341 needs CS 240 first.');
    expect(shortProblem("AI electives can't go before 2B: no option fits earlier (soonest is CO 367).")).toBe("AI electives can't go before 2B.");
    expect(shortProblem('CS 136L must be taken with or after CS 136 (1B).')).toBe('CS 136L must be taken with or after CS 136 (1B).');
  });
});
