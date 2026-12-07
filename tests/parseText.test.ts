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
