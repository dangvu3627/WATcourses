import { describe as group, expect, it } from 'vitest';
import fixture from './fixtures/calendar-sample.json';
import { parseCalendarRules } from '../src/lib/parseCalendar';
import { hasRaw, splitReq } from '../src/lib/reqTree';

// Real requisite markup from the 2026–27 Calendar (see the fixture's _source).
const tree = (code: string) => {
  const c = fixture.courses.find((x) => x.code === code);
  if (!c) throw new Error(`fixture has no ${code}`);
  return parseCalendarRules(c);
};

group('parseCalendarRules (real 2026–27 Calendar markup)', () => {
  it('reads CS 136: grade minimums inside "Complete 1 of", a corequisite, two antireq rules', () => {
    const { prereq, coreq, antireqs } = splitReq(tree('CS 136'));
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

  it('reads CS 350: "at least 1 of" groups and a program restriction', () => {
    const { prereq, restrictions } = splitReq(tree('CS 350'));
    expect(prereq?.kind).toBe('all');
    expect(JSON.stringify(prereq)).toContain('ECE 222');
    expect(restrictions[0].mode).toBe('only');
    expect(restrictions[0].groups).toContain('H-Computer Science (BCS)');
    expect(restrictions[0].groups).toContain('H-Computer Science (BMath)');
  });

  it('reads ECE 222: level and a nested restriction naming the Digital Hardware specialization', () => {
    const t = tree('ECE 222');
    expect(hasRaw(t)).toBe(false);
    const s = JSON.stringify(t);
    expect(s).toContain('CS-Digital Hardware Specialization');
    expect(s).toContain('"level":"2A"');
  });

  it('reads MATH 106: a "Not open to" restriction listing the CS programs', () => {
    const { restrictions } = splitReq(tree('MATH 106'));
    expect(restrictions[0].mode).toBe('not');
    expect(restrictions[0].groups).toContain('H-Computer Science (BCS)');
  });

  it('reads MATH 239: nested groups with grades', () => {
    expect(hasRaw(tree('MATH 239'))).toBe(false);
  });

  it('keeps the Calendar\'s empty rule in CS 448 as raw text', () => {
    expect(hasRaw(tree('CS 448'))).toBe(true);
  });
});
