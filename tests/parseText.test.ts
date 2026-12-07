import { describe as group, expect, it } from 'vitest';
import fixture from './fixtures/openapi-1259-requirements.json';
import { parseRequirementsText } from '../src/lib/parseText';
import { hasRaw, splitReq } from '../src/lib/reqTree';
import type { ReqNode } from '../src/lib/types';

// Every string here is a real `requirementsDescription` from the Open Data API (see the fixture's _source).
const text = (code: string): string => {
  const c = fixture.courses.find((x) => x.code === code);
  if (!c) throw new Error(`fixture has no ${code}`);
  return c.requirementsDescription;
};
const parse = (code: string) => parseRequirementsText(text(code))!;

group('parseRequirementsText (real Open Data API strings)', () => {
  it('reads CS 350: slash alternatives, inherited subjects, restriction and antireqs', () => {
    const { prereq, restrictions, antireqs } = splitReq(parse('CS 350'));
    expect(prereq).toEqual({
      kind: 'all',
      items: [
        { kind: 'oneOf', items: [{ kind: 'course', code: 'CS 240' }, { kind: 'course', code: 'CS 240E' }] },
        { kind: 'oneOf', items: [{ kind: 'course', code: 'CS 241' }, { kind: 'course', code: 'CS 241E' }] },
        { kind: 'oneOf', items: [{ kind: 'course', code: 'CS 246' }, { kind: 'course', code: 'CS 246E' }] },
        {
          kind: 'oneOf',
          items: [{ kind: 'course', code: 'CS 251' }, { kind: 'course', code: 'CS 251E' }, { kind: 'course', code: 'ECE 222' }],
        },
      ],
    });
    expect(restrictions).toHaveLength(1);
    expect(restrictions[0].mode).toBe('only');
    expect(restrictions[0].groups).toContain('Honours Computer Science');
    expect(antireqs).toEqual(['ECE 254', 'ECE 350', 'MTE 241', 'SE 350']);
  });

  it('reads CS 136: "one of" with grade prefixes, a corequisite and antireqs', () => {
    const { prereq, coreq, antireqs } = splitReq(parse('CS 136'));
    expect(prereq).toEqual({
      kind: 'oneOf',
      items: [
        { kind: 'course', code: 'CS 145' },
        { kind: 'course', code: 'CS 115', minGrade: 90 },
        { kind: 'course', code: 'CS 116', minGrade: 70 },
        { kind: 'course', code: 'CS 135', minGrade: 60 },
      ],
    });
    expect(coreq).toEqual([{ kind: 'course', code: 'CS 136L' }]);
    expect(antireqs).toEqual(['CS 137', 'CS 138', 'CS 146', 'PHYS 239']);
  });

  it('reads CS 246: parenthesised alternatives with grades', () => {
    const { prereq } = splitReq(parse('CS 246'));
    expect(prereq).toEqual({
      kind: 'oneOf',
      items: [
        { kind: 'all', items: [{ kind: 'course', code: 'CS 146' }, { kind: 'course', code: 'CS 136L' }] },
        { kind: 'course', code: 'CS 138', minGrade: 60 },
        { kind: 'all', items: [{ kind: 'course', code: 'CS 136L' }, { kind: 'course', code: 'CS 136', minGrade: 60 }] },
      ],
    });
  });

  it('reads CS 486: a "one of" corequisite with a bare-number list', () => {
    const { coreq, restrictions } = splitReq(parse('CS 486'));
    expect(coreq).toEqual([
      { kind: 'oneOf', items: [{ kind: 'course', code: 'STAT 206' }, { kind: 'course', code: 'STAT 231' }, { kind: 'course', code: 'STAT 241' }] },
    ]);
    expect(restrictions[0].groups).toEqual(['Computer Science', 'BMath (Data Science)']);
  });

  it('reads "Not open to" restrictions (CS 100)', () => {
    const { restrictions } = splitReq(parse('CS 100'));
    expect(restrictions[0].mode).toBe('not');
    expect(restrictions[0].groups).toContain('Mathematics');
  });

  it('reads levels with a program (MATH 239) and nested parentheses', () => {
    const tree = parse('MATH 239');
    expect(hasRaw(tree)).toBe(false);
    const { prereq } = splitReq(tree);
    expect(prereq?.kind).toBe('oneOf');
    const level = (prereq as Extract<ReqNode, { kind: 'oneOf' }>).items[1];
    expect(level).toMatchObject({ kind: 'level', level: '2A', program: 'Software Engineering' });
  });

  it('reads high-school requirements as external (MATH 137)', () => {
    const { prereq } = splitReq(parse('MATH 137'));
    expect(prereq).toEqual({ kind: 'external', text: '4U Calculus and Vectors' });
  });

  it('keeps unreadable text as raw instead of guessing', () => {
    const tree = parseRequirementsText('Prereq: Successful completion of the departmental skills quiz');
    expect(hasRaw(tree)).toBe(true);
  });

  it('parses at least 95% of the fixture fully', () => {
    const full = fixture.courses.filter((c) => !hasRaw(parseRequirementsText(c.requirementsDescription)));
    expect(full.length / fixture.courses.length).toBeGreaterThanOrEqual(0.95);
  });
});

// Real strings from the Open Data API, terms 1261/1265/1269 (fetched with a key for the committed snapshot).
group('parseRequirementsText: patterns from the 2026 terms', () => {
  const codes = (n: ReqNode | null): string[] =>
    !n ? [] : n.kind === 'course' ? [n.code] : 'items' in n ? n.items.flatMap(codes) : n.kind === 'coreq' ? codes(n.req) : [];

  it('repairs typos in course codes (ECE 423: "ECE2 52"; MSE 422: "AE392", "CIVE/ENVE/GEOE392")', () => {
    const ece = parseRequirementsText('Prereq: One of CS 350, ECE2 52, MTE 241, SE 350; One of ECE 224, MTE 325; Level at least 4A BASc/BSE')!;
    expect(hasRaw(ece)).toBe(false);
    expect(codes(ece)).toContain('ECE 252');
    const mse = parseRequirementsText('Prereq: 1 of AE392,BME364,CIVE/ENVE/GEOE392,ECON101,MSE/MSCI261,SYDE262')!;
    expect(hasRaw(mse)).toBe(false);
    expect(mse.kind).toBe('oneOf');
    expect(codes(mse)).toEqual(expect.arrayContaining(['AE 392', 'GEOE 392', 'ENVE 392', 'MSCI 261', 'SYDE 262']));
  });

  it('drops a stray subject in "241CS/241E" (CS 449)', () => {
    const n = parseRequirementsText('Prereq: CS 240/240E, 241CS/241E; Level at least 3B; Honours Computer Science, Honours Data Science (BCS), BCFM, BSE students only. Antireq: SYDE 548')!;
    expect(hasRaw(n)).toBe(false);
    expect(codes(n)).toEqual(expect.arrayContaining(['CS 240', 'CS 241', 'CS 241E']));
  });

  it('reads milestones, unit counts and "200-level" rules as external (FINE 228, DAC 302, BIOL 487)', () => {
    for (const t of [
      'Prereq: FINE 100 or 130; Fine Arts Health and Safety Milestone; Fine Arts Woodshop Workshop Milestone. Antireq: DAC 201, GBDA 101',
      'Prereq: At least 0.5 unit of DAC',
      'Prereq: One of CS 115,135, 200; 200-level STAT course; Level at least 3B within the Faculty of Science',
    ]) expect(hasRaw(parseRequirementsText(t))).toBe(false);
  });

  it('reads bare program names as restrictions (SE 464, STAT 241)', () => {
    const se = splitReq(parseRequirementsText('Prereq: CS 246/246E or 247; Software Engineering. Antireq: CS 446, ECE 452')!);
    expect(se.restrictions.map((r) => r.text)).toEqual(['Software Engineering']);
    const stat = splitReq(parseRequirementsText('Prereq: MATH 138/148 & STAT 230/240; Hon Math only. Antireq: STAT 221,231.')!);
    expect(stat.restrictions).toHaveLength(1);
  });

  it('reads programs offered as alternatives to courses (SE 463, BIOL 465)', () => {
    const se = parseRequirementsText('Prereq: One of CS 246/246E, 247, ECE 250, MSE/MSCI 342, SYDE 322, Computer Engineering Option, Computing Option, Honours Software Engineering or Software Engineering Option. Antireq: CS 445, ECE 451')!;
    expect(hasRaw(se)).toBe(false);
    const bio = parseRequirementsText('Prereq: BIOL 266 or BIOL 365; CHEM 233 or CHEM 237 or BCS Bioinformatics Specialization or BMath (CS) Bioinformatics Specialization')!;
    expect(hasRaw(bio)).toBe(false);
  });

  it('splits an average off a course list (CO 466) and scopes "for Mathematics students" (COMMST 228)', () => {
    const co = parseRequirementsText('Prereq: CO 255, CO 365, CO 367 Cumulative overall average of at least 80%')!;
    expect(hasRaw(co)).toBe(false);
    expect(codes(co)).toEqual(['CO 255', 'CO 365', 'CO 367']);
    const comm = parseRequirementsText('Prereq: COMMST 101 or for Mathematics students one of COMMST 100, COMMST 223, EMLS 101/101R, EMLS 102/102R, EMLS 129/129R, ENGL109, ENGL 129R; Level at least 2A')!;
    expect(hasRaw(comm)).toBe(false);
    expect(codes(comm)).toContain('ENGL 109');
  });

  it('reads ", or" as an alternative, not a conjunction (CS 241E)', () => {
    const { prereq } = splitReq(
      parseRequirementsText('Prereq: (CS 136L and a grade of 85% or higher in one of CS 136 or CS 146), or a grade of 85% or higher in CS 138; Honours Computer Science, Honours Data Science (BCS, BMath), BCFM, BSE students only. Antireq: CS 230, ECE 351')!,
    );
    expect(prereq?.kind).toBe('oneOf');
    expect(prereq).toMatchObject({ items: [{ kind: 'all' }, { kind: 'course', code: 'CS 138', minGrade: 85 }] });
  });
});
