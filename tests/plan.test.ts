import { describe as group, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TERMS, type Catalog, type Plan } from '../src/lib/types';
import { compareByCatalogNumber, choiceKey } from '../src/lib/codes';
import { corequisites, describe } from '../src/lib/reqTree';
import { groupMatches, courseEligibility, type Student } from '../src/lib/eligibility';
import {
  ancestors,
  defaultOrder,
  descendants,
  remainingBefore,
  resolvePlan,
  statusOf,
  checkMoves,
  earliestTerm,
  suggestedTerm,
  termLoad,
  TERM_UNITS,
  courseUnits,
  nodeUnits,
  sameTermWarnings,
  isEnriched,
  defaultOption,
  minGradeOf,
  minGradeText,
  offBoardPools,
} from '../src/lib/graph';

const root = join(import.meta.dirname, '..');
const catalog: Catalog = JSON.parse(readFileSync(join(root, 'data', 'build', 'catalog.json'), 'utf8'));
const plan = (id: string): Plan => JSON.parse(readFileSync(join(root, 'data', 'plans', `${id}.json`), 'utf8'));
const DH = plan('bcs--digital-hardware');
const NONE = plan('bcs--none');
const codes = (g: ReturnType<typeof resolvePlan>) => [...g.nodes.values()].filter((n) => n.code).map((n) => n.code!);

const bcs: Student = { program: 'bcs', specializationTitle: 'None', memberships: ['H-Computer Science (BCS)'] };
const bcsDh: Student = {
  program: 'bcs',
  specializationTitle: 'Digital Hardware',
  memberships: ['H-Computer Science (BCS)', 'CS-Digital Hardware Specialization'],
};

group('eligibility filter', () => {
  it('reads program and faculty descriptions', () => {
    expect(groupMatches('H-Computer Science (BCS)', bcs)).toBe(true);
    expect(groupMatches('Honours Computer Science', bcs)).toBe(true);
    expect(groupMatches('Honours Mathematics', bcs)).toBe(true);
    expect(groupMatches('a Faculty of Mathematics program', bcs)).toBe(true);
    expect(groupMatches('Honours Data Science (BCS)', bcs)).toBe(false);
    expect(groupMatches('H-Software Engineering', bcs)).toBe(false);
    expect(groupMatches('Mathematics/BASE', bcs)).toBe(false);
    expect(groupMatches('a BASc program', bcs)).toBe(false);
    expect(groupMatches('CS-Digital Hardware Specialization', bcs)).toBe(false);
    expect(groupMatches('CS-Digital Hardware Specialization', bcsDh)).toBe(true);
    expect(groupMatches('Computer Science/Digital Hardware Specialization', bcsDh)).toBe(true);
  });

  it('hides courses closed to CS students and opens ECE 222 only to Digital Hardware', () => {
    expect(courseEligibility(catalog.courses['MATH 106'], bcs).eligible).toBe(false);
    expect(courseEligibility(catalog.courses['CS 350'], bcs).eligible).toBe(true);
    expect(courseEligibility(catalog.courses['ECE 222'], bcs).eligible).toBe(false);
    expect(courseEligibility(catalog.courses['ECE 222'], bcsDh).eligible).toBe(true);
  });

  it('flags every restricted course and slot option instead of hiding it', () => {
    for (const p of [DH, NONE, plan('bmath--software-engineering'), plan('bcs--artificial-intelligence')]) {
      const g = resolvePlan(p, catalog);
      const student = { program: p.program, specializationTitle: p.specializationTitle, memberships: p.memberships };
      for (const n of g.nodes.values()) {
        if (!n.code) continue;
        const e = courseEligibility(catalog.courses[n.code], student);
        if (!e.eligible) expect(n.restrictedNote, `${p.id}: ${n.code}`).toBeDefined();
      }
      for (const n of g.nodes.values()) {
        for (const o of n.slot?.options ?? []) expect(courseEligibility(catalog.courses[o], student).eligible, `${p.id}: ${o}`).toBe(!n.slot!.restricted?.includes(o));
      }
    }
  });
});

group('"one of" default rule', () => {
  it('orders by lowest catalog number, then subject', () => {
    expect(defaultOrder(['CS 146', 'CS 136'])).toEqual(['CS 136', 'CS 146']);
    expect(defaultOrder(['MATH 147', 'MATH 137'])).toEqual(['MATH 137', 'MATH 147']);
    expect(defaultOrder(['MTE 120', 'GENE 120'])).toEqual(['GENE 120', 'MTE 120']);
    expect(compareByCatalogNumber('CS 240', 'CS 240E')).toBeLessThan(0);
  });

  it('defaults to CS 136 and switches to CS 146 everywhere when picked', () => {
    const before = resolvePlan(DH, catalog);
    expect(codes(before)).toContain('CS 136');
    expect(codes(before)).not.toContain('CS 146');
    const node = before.nodes.get('CS 136')!;
    expect(node.choice?.options).toEqual(['CS 136', 'CS 146']);

    const after = resolvePlan(DH, catalog, { [choiceKey(['CS 136', 'CS 146'])]: 'CS 146' });
    expect(codes(after)).toContain('CS 146');
    expect(codes(after)).not.toContain('CS 136');
    // The dropdown stays so the student can switch back.
    expect(after.nodes.get('CS 146')!.choice?.chosen).toBe('CS 146');
    expect(after.nodes.get('CS 146')!.choice?.options).toEqual(['CS 136', 'CS 146']);
    // Edges and traces follow the pick: CS 246 now builds on CS 146, not CS 136.
    expect(after.edges.some((e) => e.from === 'CS 146' && e.to === 'CS 246')).toBe(true);
    expect(after.edges.some((e) => e.from === 'CS 136')).toBe(false);
    expect(ancestors(after, 'CS 350').has('CS 146')).toBe(true);
    expect(ancestors(after, 'CS 350').has('CS 136')).toBe(false);
  });

  it('uses a plan\'s cited default where the Calendar names one (CS 135, MATH 137)', () => {
    const g = resolvePlan(NONE, catalog);
    expect(codes(g)).toContain('CS 135');
    expect(codes(g)).toContain('MATH 137');
    expect(g.nodes.get('CS 135')!.choice?.defaultReason).toMatch(/normally start in CS135/);
  });
});

group('trace', () => {
  const tiny = {
    edges: [
      { from: 'A', to: 'B', kind: 'prereq' as const },
      { from: 'B', to: 'C', kind: 'prereq' as const },
      { from: 'X', to: 'C', kind: 'prereq' as const },
      { from: 'C', to: 'D', kind: 'prereq' as const },
      { from: 'L', to: 'B', kind: 'coreq' as const },
    ],
  };

  it('finds ancestors and descendants, ignoring corequisite links', () => {
    expect([...ancestors(tiny, 'C')].sort()).toEqual(['A', 'B', 'X']);
    expect([...descendants(tiny, 'B')].sort()).toEqual(['C', 'D']);
    expect(ancestors(tiny, 'B').has('L')).toBe(false);
  });

  it('traces CS 350 on BCS + Digital Hardware in term order', () => {
    const g = resolvePlan(DH, catalog);
    const anc = ancestors(g, 'CS 350');
    for (const c of ['CS 135', 'CS 136', 'CS 240', 'CS 241', 'CS 246', 'ECE 222', 'ECE 124']) expect(anc.has(c)).toBe(true);
    expect(anc.has('CS 251')).toBe(false);
    const remaining = remainingBefore(g, 'CS 350', '1A');
    expect(remaining.length).toBe([...anc].filter((a) => g.nodes.get(a)!.term !== '1A').length);
    expect(descendants(g, 'CS 350').has('ECE 423')).toBe(true);
  });
});

group('BCS + Digital Hardware behaviour', () => {
  it('shows ECE 222 where plain BCS shows CS 251, plus the DH courses', () => {
    const dh = codes(resolvePlan(DH, catalog));
    const none = codes(resolvePlan(NONE, catalog));
    expect(none).toContain('CS 251');
    expect(dh).not.toContain('CS 251');
    for (const c of ['ECE 222', 'ECE 124', 'ECE 224', 'ECE 327', 'ECE 423']) expect(dh).toContain(c);
    const arch = [...resolvePlan(DH, catalog).nodes.values()].find((n) => n.reqId === 'dh-arch')!;
    expect(arch.choice?.options.sort()).toEqual(['CS 450', 'ECE 320']);
  });

  it('removes every ECE, MTE and GENE course when the specialization is None', () => {
    const g = resolvePlan(NONE, catalog);
    const eng = (c: string) => /^(ECE|MTE|GENE) /.test(c);
    expect(codes(g).filter(eng)).toEqual([]);
    for (const n of g.nodes.values()) expect((n.slot?.options ?? []).filter(eng)).toEqual([]);
  });

  it('keeps electives off the path: pools appear only as slots', () => {
    const g = resolvePlan(DH, catalog);
    const systems = [...g.nodes.values()].filter((n) => n.reqId === 'dh-systems');
    expect(systems.every((n) => n.kind === 'slot')).toBe(true);
    expect(codes(g)).not.toContain('CS 452');
  });

  it('marks 1A and 1B as done when the current term is 2A', () => {
    const g = resolvePlan(DH, catalog);
    for (const n of g.nodes.values()) {
      const s = statusOf(g, n.id, '2A');
      if (n.term === '1A' || n.term === '1B') expect(s).toBe('done');
      if (n.term === '2A') expect(s).toBe('now');
    }
    expect(statusOf(g, 'CS 240', '2A')).toBe('open');
  });
});

group('picking a course for a "Choose 1" slot', () => {
  const firstSlot = (g: ReturnType<typeof resolvePlan>, reqId: string) =>
    [...g.nodes.values()].find((n) => n.kind === 'slot' && n.reqId === reqId)!;

  it('puts the pick on the path in the slot term, with its prerequisites and edges', () => {
    const open = resolvePlan(DH, catalog);
    const slot = firstSlot(open, 'dh-systems');
    expect(slot.slot!.options).toContain('CS 452');
    const g = resolvePlan(DH, catalog, { [slot.id]: 'CS 452' });
    expect(g.nodes.has(slot.id)).toBe(false);
    const n = g.nodes.get('CS 452')!;
    expect(n.kind).toBe('course');
    expect(n.fills?.slotId).toBe(slot.id);
    expect(n.term).toBe(slot.term);
    expect(ancestors(g, 'CS 452').has('CS 350')).toBe(true);
    // The pool's other slot stays open.
    expect([...g.nodes.values()].filter((x) => x.kind === 'slot' && x.reqId === 'dh-systems')).toHaveLength(1);
  });

  it('ignores a pick that is not an option or is already on the path', () => {
    const slot = firstSlot(resolvePlan(DH, catalog), 'dh-systems');
    expect(resolvePlan(DH, catalog, { [slot.id]: 'CS 999' }).nodes.has(slot.id)).toBe(true);
    const other = slot.id.replace(/:0$/, ':1');
    const g = resolvePlan(DH, catalog, { [slot.id]: 'CS 452', [other]: 'CS 452' });
    expect(g.nodes.has(other)).toBe(true);
  });

  it('moves a pick later when its prerequisites need it', () => {
    // The pick sits after every course it needs, even if that is later than the slot's term.
    const g0 = resolvePlan(NONE, catalog);
    const s = [...g0.nodes.values()].find((x) => x.kind === 'slot' && x.slot!.options.includes('CS 343'))!;
    const g = resolvePlan(NONE, catalog, { [s.id]: 'CS 343' });
    const n = g.nodes.get('CS 343')!;
    for (const a of ancestors(g, 'CS 343')) expect(TERMS.indexOf(g.nodes.get(a)!.term)).toBeLessThan(TERMS.indexOf(n.term));
  });
});

group('moving courses between terms', () => {
  const term = (moves: Record<string, string>, id: string) => resolvePlan(DH, catalog, {}, { terms: moves as never }).nodes.get(id)!.term;

  it('moves STAT 230 from 2A to 1B: its prerequisite MATH 137 is in 1A', () => {
    expect(term({}, 'STAT 230')).toBe('2A');
    expect(checkMoves(DH, catalog, {}, {}, { 'STAT 230': '1B' })).toEqual([]);
    expect(term({ 'STAT 230': '1B' }, 'STAT 230')).toBe('1B');
  });

  it('refuses a move before a prerequisite, and names it', () => {
    const p = checkMoves(DH, catalog, {}, {}, { 'CS 240': '1B' });
    expect(p.length).toBeGreaterThan(0);
    expect(p.join(' ')).toMatch(/CS 240 needs CS 2\d\d first/);
  });

  it('refuses a move that leaves a later course without its prerequisite', () => {
    // CS 240 (2B) needs STAT 230.
    expect(checkMoves(DH, catalog, {}, {}, { 'STAT 230': '3A' }).join(' ')).toMatch(/CS 240 needs STAT 230 first/);
  });

  it(`allows a term past ${TERM_UNITS} units (only flagged), and a swap`, () => {
    // 1B: CS 136, MATH 136, MATH 138, a communication slot (0.5 each) and CS 136L (0.25) = 2.25.
    expect(termLoad(resolvePlan(DH, catalog), catalog)['1B']).toMatchObject({ units: 2.25, courses: 5 });
    const full = { 'STAT 230': '1B' } as const;
    expect(checkMoves(DH, catalog, {}, {}, full)).toEqual([]);
    const six = { ...full, 'MTE 120': '1B' } as const;
    expect(checkMoves(DH, catalog, {}, full, six)).toEqual([]);
    // + STAT 230 (0.5) + MTE 120 (0.75) = 3.5 units in 7 courses.
    expect(termLoad(resolvePlan(DH, catalog, {}, { terms: six }), catalog)['1B']).toMatchObject({ units: 3.5, courses: 7 });
    // Swap: MTE 120 into 1B, STAT 230 back to 2A.
    expect(checkMoves(DH, catalog, {}, full, { 'STAT 230': '2A', 'MTE 120': '1B' })).toEqual([]);
  });

  it('refuses moving an elective slot before any of its options could be taken', () => {
    const ai = plan('bcs--artificial-intelligence');
    const slot = 'slot:ai-4:0';
    const p = checkMoves(ai, catalog, {}, {}, { [slot]: '1A' });
    expect(p.join(' ')).toMatch(/AI electives can't go before 2B: no option fits earlier \(soonest is CO 367: it needs CO 250/);
    const e = earliestTerm(resolvePlan(ai, catalog), catalog, slot)!;
    expect(checkMoves(ai, catalog, {}, {}, { [slot]: e.term })).toEqual([]);
    // A communication slot has first-year options, so 1A is fine.
    expect(checkMoves(ai, catalog, {}, {}, { 'slot:comm-2:0': '1A' })).toEqual([]);
  });

  it('allows a course earlier than its suggested term when no Calendar rule stops it', () => {
    // COMMST 223 has no requisites; picked for the List 1 or 2 slot it is suggested for 1B.
    const ai = plan('bcs--artificial-intelligence');
    const ch = { 'slot:comm-2:0': 'COMMST 223' };
    expect(catalog.courses['COMMST 223'].requisiteText).toBe('');
    expect(resolvePlan(ai, catalog, ch).nodes.get('COMMST 223')!.term).toBe('1B');
    expect(checkMoves(ai, catalog, ch, {}, { 'COMMST 223': '1A' })).toEqual([]);
    expect(suggestedTerm(resolvePlan(ai, catalog, ch), catalog, 'COMMST 223')).toEqual({ term: '1B' });
  });

  it("treats a course's year as a suggestion, not a rule (BIOL 239 in 1A)", () => {
    const bio = plan('bcs--bioinformatics');
    const g = resolvePlan(bio, catalog);
    expect(suggestedTerm(g, catalog, 'BIOL 239')).toEqual({ term: '2A', yearLevel: 200 });
    expect(earliestTerm(g, catalog, 'BIOL 239')).toBeNull();
    // No level or prerequisite rule, and a full 1A doesn't block it either.
    expect(checkMoves(bio, catalog, {}, {}, { 'BIOL 239': '1A' })).toEqual([]);
  });

  it('still refuses a 400-level course before its prerequisites (CS 486 needs CS 341)', () => {
    const ai = plan('bcs--artificial-intelligence');
    expect(resolvePlan(ai, catalog).nodes.get('CS 341')!.term).toBe('3A');
    expect(checkMoves(ai, catalog, {}, {}, { 'CS 486': '2B' }).join(' ')).toMatch(/CS 486 needs CS 341 first/);
  });

  it('allows a course in the same term as its prerequisite, flagged on both (CS 486 with CS 341)', () => {
    const ai = plan('bcs--artificial-intelligence');
    expect(checkMoves(ai, catalog, {}, {}, { 'CS 486': '3A' })).toEqual([]);
    const w = sameTermWarnings(resolvePlan(ai, catalog, {}, { terms: { 'CS 486': '3A' } }));
    expect(w.get('CS 486')).toContain('Same term as its prerequisite CS 341');
    expect(w.get('CS 341')).toContain('Same term as CS 486, which needs it');
  });

  it("flags the plan's own same-term pair (ECE 222 and CS 350 in Digital Hardware 3A)", () => {
    const w = sameTermWarnings(resolvePlan(DH, catalog));
    expect(w.get('CS 350')).toContain('Same term as its prerequisite ECE 222');
  });

  it('does not flag a corequisite in the same term (CS 136 with CS 136L)', () => {
    const w = sameTermWarnings(resolvePlan(NONE, catalog));
    expect(w.has('CS 136L')).toBe(false);
    expect(w.has('CS 136')).toBe(false);
  });

  it('counts the term load in Calendar units (CS 136L is 0.25)', () => {
    expect(courseUnits(catalog, 'CS 136L')).toBe(0.25);
    expect(courseUnits(catalog, 'MTE 120')).toBe(0.75);
    expect(courseUnits(catalog, 'CS 136')).toBe(0.5);
    // Not in the Calendar: the fallback rule (0.5, or 0.25 for a code ending in L).
    expect(catalog.courses['CS 460W']?.units).toBeUndefined();
    expect(courseUnits(catalog, 'CS 460W')).toBe(0.5);
    const g = resolvePlan(NONE, catalog);
    const in1B = [...g.nodes.values()].filter((n) => n.term === '1B');
    const load = termLoad(g, catalog)['1B'];
    expect(load.courses).toBe(in1B.length);
    expect(load.units).toBe(0.5 * (in1B.length - 1) + 0.25);
    expect(load.odd).toEqual([{ id: 'CS 136L', label: 'CS 136L', units: 0.25 }]);
  });

  it('gives a "Choose 1" slot the units its options share, else 0.5', () => {
    const g = resolvePlan(NONE, catalog);
    const slot = [...g.nodes.values()].find((n) => n.kind === 'slot')!;
    expect(nodeUnits(catalog, slot)).toBe(0.5);
    const labs = { ...slot, slot: { ...slot.slot!, options: ['CS 136L', 'BIOL 130L'] } };
    expect(nodeUnits(catalog, labs)).toBe(0.25);
    const mixed = { ...slot, slot: { ...slot.slot!, options: ['CS 136L', 'CS 136'] } };
    expect(nodeUnits(catalog, mixed)).toBe(0.5);
  });

  it('keeps every default CS plan within the usual load in 1B (CS 136L on top of four courses)', () => {
    for (const id of ['bcs--none', 'bcs--digital-hardware', 'bmath--none']) {
      expect(termLoad(resolvePlan(plan(id), catalog), catalog)['1B'].units).toBeLessThanOrEqual(TERM_UNITS);
    }
  });

  it('keeps old problems from blocking an unrelated move (CS 350 and ECE 222 both in 3A)', () => {
    expect(checkMoves(DH, catalog, {}, {}, { 'STAT 230': '1B' })).toEqual([]);
  });
});

group('defaults', () => {
  it('never defaults to an enriched course, on any program or specialization', () => {
    const ids = readdirSync(join(root, 'data', 'plans')).filter((f) => f.includes('--') && f.endsWith('.json')).map((f) => f.slice(0, -5));
    expect(ids.length).toBeGreaterThan(10);
    for (const p of ids.map(plan)) {
      const g = resolvePlan(p, catalog);
      for (const n of g.nodes.values()) {
        if (n.choice) expect(isEnriched(n.choice.defaultCode), `${p.id}: ${n.choice.key}`).toBe(false);
        if (n.code && n.choice) expect(isEnriched(n.code), `${p.id}: ${n.code}`).toBe(false);
      }
    }
  });

  it('defaults to the course the degree names, over the lowest number (MATH 137 over MATH 127)', () => {
    const g = resolvePlan(NONE, catalog);
    expect(g.nodes.has('MATH 137')).toBe(true);
    expect(g.nodes.has('MATH 127')).toBe(false);
    expect(defaultOption('MATH 137', ['MATH 127', 'MATH 137', 'MATH 147'])).toBe('MATH 137');
    expect(defaultOption(undefined, ['MATH 127', 'MATH 137'])).toBe('MATH 127');
    expect(defaultOption('CS 145', ['CS 145', 'CS 135'])).toBe('CS 135');
    expect(isEnriched('CS 240E')).toBe(true);
    expect(isEnriched('CS 240')).toBe(false);
  });
});

group('restricted courses', () => {
  it('keeps restricted "one of" options pickable, marked, and flags the pick (GENE 123 / MTE 120)', () => {
    const g = resolvePlan(DH, catalog);
    const n = [...g.nodes.values()].find((x) => x.choice?.options.includes('MTE 120'))!;
    expect(n.choice!.options).toEqual(expect.arrayContaining(['GENE 123', 'MTE 120']));
    expect(n.restrictedNote?.length).toBeGreaterThan(0);
    expect(g.nodes.get('ECE 423')?.restrictedNote?.length).toBeGreaterThan(0);
  });
});

group('corequisites', () => {
  it('lists CS 136L for CS 136 and CS 136 (or CS 146) for CS 136L', () => {
    expect(corequisites('CS 136', catalog)).toEqual([{ codes: ['CS 136L'], from: 'own' }]);
    expect(corequisites('CS 136L', catalog)).toEqual([{ codes: ['CS 136', 'CS 146'], from: 'own' }]);
  });

  it('adds courses that list this one as a corequisite without being listed back', () => {
    const fromCs146 = corequisites('CS 146', catalog);
    expect(fromCs146.some((g) => g.codes.includes('CS 136L'))).toBe(true);
    expect(corequisites('CS 135', catalog)).toEqual([]);
  });
});

group('minimum prerequisite grade', () => {
  const g = resolvePlan(NONE, catalog);

  it('follows the branch the plan takes: CS 136 needs 60% in CS 135', () => {
    const m = minGradeOf(g, catalog, 'CS 136')!;
    expect(m).toMatchObject({ grade: 60, guess: false });
    expect(minGradeText(m)).toBe('Needs ≥60% in CS 135');
  });

  it('switches with the pick: CS 136 on a CS 145 path has no minimum', () => {
    const n = [...g.nodes.values()].find((x) => x.choice?.options.includes('CS 145') && x.choice.options.includes('CS 135'));
    if (!n) return;
    const g2 = resolvePlan(NONE, catalog, { [n.choice!.key]: 'CS 145' });
    expect(minGradeOf(g2, catalog, 'CS 136')).toBeNull();
  });

  it('has no badge for a course without graded prerequisites', () => {
    expect(minGradeOf(g, catalog, 'CS 135')).toBeNull();
  });

  it('drops grades from the side panel text when asked', () => {
    const req = { kind: 'oneOf' as const, items: [{ kind: 'course' as const, code: 'CS 135', minGrade: 60 }, { kind: 'course' as const, code: 'CS 145' }] };
    expect(describe(req)).toBe('CS 135 (≥60%) or CS 145');
    expect(describe(req, { grades: false })).toBe('CS 135 or CS 145');
  });
});

group('restricted electives', () => {
  const ai = plan('bcs--artificial-intelligence');
  const open = resolvePlan(ai, catalog);
  const slot = [...open.nodes.values()].find((n) => n.slot?.options.includes('ECE 380'))!;

  it('offers a course whose level rule names another program, after the open ones', () => {
    const { options, restricted } = slot.slot!;
    expect(restricted).toContain('ECE 380');
    expect(options.slice(-restricted!.length)).toEqual(restricted);
  });

  it('warns on the box when one is picked', () => {
    const n = resolvePlan(ai, catalog, { [slot.id]: 'ECE 380' }).nodes.get('ECE 380')!;
    expect(n.fills?.slotId).toBe(slot.id);
    expect(n.restrictedNote?.join()).toContain('Level at least 3A');
  });
});

group('requirements with no box on the board', () => {
  it('lists breadth for every plan, and every pool is either on the board or listed', () => {
    const ids = readdirSync(join(root, 'data', 'plans')).filter((f) => f.includes('--')).map((f) => f.replace('.json', ''));
    expect(ids).toHaveLength(18);
    for (const id of ids) {
      const p = plan(id);
      const off = offBoardPools(p);
      expect(off.map((r) => r.id)).toEqual(['breadth-arts', 'breadth-science', 'breadth-either']);
      expect(off.reduce((n, r) => n + r.count, 0)).toBe(8);
      const g = resolvePlan(p, catalog);
      const onBoard = new Set([...g.nodes.values()].map((n) => n.reqId));
      for (const r of p.requirements) if (r.kind === 'pool' && !off.includes(r)) expect(onBoard.has(r.id), `${id} ${r.id}`).toBe(true);
    }
  });
});
