import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Catalog, Plan } from '../src/lib/types';
import { resolvePlan } from '../src/lib/graph';
import { alsoCountsToward, planOverlaps } from '../src/lib/overlap';

const root = join(import.meta.dirname, '..');
const catalog: Catalog = JSON.parse(readFileSync(join(root, 'data/build/catalog.json'), 'utf8'));
const plan = (id: string): Plan => JSON.parse(readFileSync(join(root, 'data/plans', `${id}.json`), 'utf8'));

describe('courses that fit more than one category', () => {
  const dh = plan('bcs--digital-hardware');

  it('CS 450 for "CS 450 or ECE 320" also fits an upper-year CS elective', () => {
    const also = alsoCountsToward(dh, catalog, 'CS 450', 'dh-arch');
    expect(also.map((a) => a.label)).toEqual(['Upper-year CS elective']);
    expect(also[0].detail.some((d) => d.includes('CS 440–489'))).toBe(true);
  });

  it('ECE 320, the other option, fits nothing else', () => {
    expect(alsoCountsToward(dh, catalog, 'ECE 320', 'dh-arch')).toEqual([]);
  });

  it('a core course never counts as an elective (pools are additional)', () => {
    expect(alsoCountsToward(dh, catalog, 'CS 341', 'cs-341')).toEqual([]);
  });

  it('the upper-year CS pools are one category, not three', () => {
    const none = plan('bcs--none');
    const upper = none.requirements.filter((r) => r.kind === 'pool' && r.group === 'Upper-year CS');
    expect(upper.length).toBeGreaterThan(1);
    for (const r of upper) expect(alsoCountsToward(none, catalog, 'CS 452', r.id)).toEqual([]);
  });

  it('a pick into an upper-year slot notes the specialization pool it also fits', () => {
    const upper = dh.requirements.find((r) => r.kind === 'pool' && r.group === 'Upper-year CS' && r.title === 'CS 440–489')!;
    const also = alsoCountsToward(dh, catalog, 'CS 452', upper.id);
    expect(also.map((a) => a.label)).toEqual(['Digital Hardware: Systems']);
  });

  it('on the plan: CS 450 is flagged once picked; MATH 137 is not', () => {
    const g = resolvePlan(dh, catalog, { 'CS 450|ECE 320': 'CS 450' });
    const m = planOverlaps(g, catalog);
    expect(m.get('CS 450')?.[0].label).toBe('Upper-year CS elective');
    expect(m.has('MATH 137')).toBe(false);
    expect(m.has('ECE 320')).toBe(false);
  });
});
