// Hand-transcribed plan requirements, 2026–27 Undergraduate Calendar.
//
// This is the hand-written source for data/plans/*.json. `npm run data:plans` combines each
// program with each specialization and writes one JSON file per plan; those files are what the
// build and the app read. Every value here was copied from the sources cited next to it. Where a
// source was unclear, the question is in data/OPEN_QUESTIONS.md instead of a guess.
//
// Term placement comes from the CS school's suggested course sequences ("Begin with CS 135 or
// CS 145" column). The newest published sequences are 2022–23; see OPEN_QUESTIONS.md.

import type { PlanRequirement, PlanSource, Term } from '../src/lib/types';

const CAL = 'https://uwaterloo.ca/academic-calendar/undergraduate-studies/catalog#/programs/view/';
const CHECKLIST = 'https://cs.uwaterloo.ca/sites/default/files/uploads/documents/';
const SEQ = 'https://uwaterloo.ca/computer-science/sites/default/files/uploads/documents/';

export const CALENDAR_YEAR = '2026-27';

// ---------------------------------------------------------------------------
// Shared lists

/** BCS and BMath degree requirements, Undergraduate Communication Requirement, List 1. */
export const COMM_LIST_1 = ['COMMST 100', 'COMMST 223', 'EMLS 101', 'EMLS 102', 'EMLS 129', 'ENGL 109', 'ENGL 129'];
/** List 2 (excluding "1 additional course from List 1"). */
export const COMM_LIST_2 = [
  'COMMST 225', 'COMMST 227', 'COMMST 228', 'EMLS 103', 'EMLS 104', 'EMLS 110', 'ENGL 101B', 'ENGL 108B',
  'ENGL 108D', 'ENGL 119', 'ENGL 208B', 'ENGL 209', 'ENGL 210E', 'ENGL 210F', 'ENGL 378',
];

const CS135_DEFAULT_REASON =
  'Calendar, Bachelor of Mathematics degree requirements (List A note): "Students majoring in Computer Science normally start in CS135." The CS school\'s suggested sequences also begin with CS 135.';
const CALC_DEFAULT_REASON =
  'The CS checklists and suggested course sequences place MATH 137/138 in 1A/1B; MATH 127/128 are the calculus courses for the Faculty of Science. See OPEN_QUESTIONS.md.';

function communication(): PlanRequirement[] {
  return [
    {
      id: 'comm-1',
      kind: 'pool',
      count: 1,
      courses: COMM_LIST_1,
      title: 'Communication List 1',
      rule: 'One List 1 course with at least 60%, taken in your first term and before 2A.',
      group: 'Communication',
      electiveGroup: 'communication',
      slotTerms: ['1A'],
    },
    {
      id: 'comm-2',
      kind: 'pool',
      count: 1,
      courses: [...COMM_LIST_1, ...COMM_LIST_2],
      title: 'Communication List 1 or 2',
      rule: 'A second course from List 1 or List 2.',
      group: 'Communication',
      electiveGroup: 'communication',
      slotTerms: ['1B'],
    },
  ];
}

function breadth(): PlanRequirement[] {
  return [
    {
      id: 'breadth-arts',
      kind: 'pool',
      count: 2,
      ruleOnly: true,
      title: 'Arts, or BET, BUS, COMM, STV',
      rule: '1.0 unit (2 courses) from the Faculty of Arts, or with subject code BET, BUS, COMM or STV.',
      group: 'Breadth',
      electiveGroup: 'breadth',
    },
    {
      id: 'breadth-science',
      kind: 'pool',
      count: 2,
      ruleOnly: true,
      title: 'Environment, Health or Science',
      rule: '1.0 unit (2 courses) from the Faculties of Environment, Health or Science.',
      group: 'Breadth',
      electiveGroup: 'breadth',
    },
    {
      id: 'breadth-either',
      kind: 'pool',
      count: 4,
      ruleOnly: true,
      title: 'Either of the above',
      rule: '2.0 more units (4 courses) from either list. Of the 4.0 elective units, at least 1.0 must be at the 200 level or higher; a course used for the communication requirement or cross-listed with a math course cannot count.',
      group: 'Breadth',
      electiveGroup: 'breadth',
    },
  ];
}

// ---------------------------------------------------------------------------
// Programs

export interface ProgramPart {
  key: string;
  title: string;
  short: string;
  /** Calendar program code, as "Enrolled in …" restrictions name it. */
  code: string;
  sources: PlanSource[];
  /** Checklist file stem: 2026-present-<stem>-<spec>1.pdf */
  checklistStem: string;
  notes: string[];
  requirements: PlanRequirement[];
}

export const PROGRAMS: ProgramPart[] = [
  {
    key: 'bcs',
    title: 'Bachelor of Computer Science',
    short: 'BCS',
    code: 'H-Computer Science (BCS)',
    checklistStem: 'bcs',
    sources: [
      { title: 'Calendar 2026–27: Computer Science (BCS – Honours)', url: CAL + '67cb0e1ad8d48c4e8a4fdf6c' },
      { title: 'Calendar 2026–27: Bachelor of Computer Science degree requirements', url: CAL + '698b855095bbe0c335e74e4d' },
      { title: 'CS school: suggested course sequence 2022–23, BCS', url: SEQ + 'scs-2022-2023-bcs.pdf' },
    ],
    notes: [],
    requirements: [
      { id: 'cs-1', kind: 'oneOf', options: ['CS 115', 'CS 135', 'CS 145'], default: 'CS 135', defaultReason: CS135_DEFAULT_REASON, group: 'BCS core', suggestedTerm: '1A' },
      { id: 'cs-2', kind: 'oneOf', options: ['CS 136', 'CS 146'], group: 'BCS core', suggestedTerm: '1B' },
      { id: 'cs-136l', kind: 'course', course: 'CS 136L', group: 'BCS core', suggestedTerm: '1B' },
      { id: 'cs-245', kind: 'oneOf', options: ['CS 245', 'CS 245E'], group: 'BCS core', suggestedTerm: '2A' },
      { id: 'cs-246', kind: 'oneOf', options: ['CS 246', 'CS 246E'], group: 'BCS core', suggestedTerm: '2A' },
      { id: 'cs-240', kind: 'oneOf', options: ['CS 240', 'CS 240E'], group: 'BCS core', suggestedTerm: '2B' },
      { id: 'cs-241', kind: 'oneOf', options: ['CS 241', 'CS 241E'], group: 'BCS core', suggestedTerm: '2B' },
      { id: 'cs-251', kind: 'oneOf', options: ['CS 251', 'CS 251E'], group: 'BCS core', suggestedTerm: '2B' },
      { id: 'cs-341', kind: 'course', course: 'CS 341', group: 'BCS core', suggestedTerm: '3A' },
      { id: 'cs-350', kind: 'course', course: 'CS 350', group: 'BCS core', suggestedTerm: '3A' },
      { id: 'math-135', kind: 'oneOf', options: ['MATH 135', 'MATH 145'], group: 'BCS core', suggestedTerm: '1A' },
      { id: 'math-137', kind: 'oneOf', options: ['MATH 127', 'MATH 137', 'MATH 147'], default: 'MATH 137', defaultReason: CALC_DEFAULT_REASON, group: 'BCS core', suggestedTerm: '1A' },
      { id: 'math-136', kind: 'oneOf', options: ['MATH 136', 'MATH 146'], group: 'BCS core', suggestedTerm: '1B' },
      { id: 'math-138', kind: 'oneOf', options: ['MATH 128', 'MATH 138', 'MATH 148'], default: 'MATH 138', defaultReason: CALC_DEFAULT_REASON, group: 'BCS core', suggestedTerm: '1B' },
      { id: 'stat-230', kind: 'oneOf', options: ['STAT 230', 'STAT 240'], group: 'BCS core', suggestedTerm: '2A' },
      { id: 'math-239', kind: 'oneOf', options: ['MATH 239', 'MATH 249'], group: 'BCS core', suggestedTerm: '2B' },
      { id: 'stat-231', kind: 'oneOf', options: ['STAT 231', 'STAT 241'], group: 'BCS core', suggestedTerm: '3A' },
      {
        id: 'cs-upper-1',
        kind: 'pool',
        count: 3,
        ranges: [{ subject: 'CS', from: 340, to: 398 }, { subject: 'CS', from: 440, to: 489 }],
        title: 'CS 340–398 or 440–489',
        rule: '3 courses from CS 340–398 or CS 440–489.',
        group: 'Upper-year CS',
        electiveGroup: 'upper-cs',
        slotTerms: ['3B', '3B', '4A'],
        slotTermsComputed: true,
        note: 'The suggested sequence places two CS 3xx/4xx courses in 3B; the rest of 4A/4B is "courses to complete degree requirements", so the 4A slot is placed by this app.',
      },
      {
        id: 'cs-upper-2',
        kind: 'pool',
        count: 2,
        ranges: [{ subject: 'CS', from: 440, to: 489 }],
        title: 'CS 440–489',
        rule: '2 more courses from CS 440–489.',
        group: 'Upper-year CS',
        electiveGroup: 'upper-cs',
        slotTerms: ['4A', '4B'],
        slotTermsComputed: true,
      },
      {
        id: 'cs-upper-3',
        kind: 'pool',
        count: 1,
        ranges: [{ subject: 'CS', from: 440, to: 498 }],
        courses: ['CO 487', 'CS 499T', 'STAT 440'],
        title: 'CS 440–498, CS 499T, CO 487 or STAT 440',
        rule: '1 course from CS 440–498, CS 499T, CO 487 or STAT 440 (or a CS 600/700-level course with permission).',
        group: 'Upper-year CS',
        electiveGroup: 'upper-cs',
        slotTerms: ['4B'],
        slotTermsComputed: true,
      },
      ...communication(),
      ...breadth(),
    ],
  },
  {
    key: 'bmath',
    title: 'Bachelor of Mathematics (Computer Science)',
    short: 'BMath (CS)',
    code: 'H-Computer Science (BMath)',
    checklistStem: 'bmath-cs',
    sources: [
      { title: 'Calendar 2026–27: Computer Science (BMath – Honours)', url: CAL + '67d364442f9e49aba34bca85' },
      { title: 'Calendar 2026–27: Bachelor of Mathematics degree requirements (List A)', url: CAL + '67d338a3d8d48c4e8a5a889d' },
      { title: 'CS school: suggested course sequence 2022–23, BMath (CS)', url: SEQ + 'scs-2022-2023-bmath-cs.pdf' },
    ],
    notes: [
      'BMath List A also accepts CS 116 and MATH 106 in places; for a CS major the Calendar says CS 136 must follow CS 116, so this plan lists CS 136/146 only. See OPEN_QUESTIONS.md.',
      'List A\'s "MATH 237/239/247/249" requirement is met by the major\'s MATH 237/247 and MATH 239/249 requirements, so it is not listed separately.',
    ],
    requirements: [
      { id: 'cs-1', kind: 'oneOf', options: ['CS 115', 'CS 135', 'CS 145'], default: 'CS 135', defaultReason: CS135_DEFAULT_REASON, group: 'BMath List A', suggestedTerm: '1A' },
      { id: 'cs-2', kind: 'oneOf', options: ['CS 136', 'CS 146'], group: 'BMath List A', suggestedTerm: '1B' },
      { id: 'cs-136l', kind: 'course', course: 'CS 136L', group: 'CS major', suggestedTerm: '1B' },
      { id: 'cs-245', kind: 'oneOf', options: ['CS 245', 'CS 245E'], group: 'CS major', suggestedTerm: '2A' },
      { id: 'cs-246', kind: 'oneOf', options: ['CS 246', 'CS 246E'], group: 'CS major', suggestedTerm: '2A' },
      { id: 'cs-240', kind: 'oneOf', options: ['CS 240', 'CS 240E'], group: 'CS major', suggestedTerm: '2B' },
      { id: 'cs-241', kind: 'oneOf', options: ['CS 241', 'CS 241E'], group: 'CS major', suggestedTerm: '2B' },
      { id: 'cs-251', kind: 'oneOf', options: ['CS 251', 'CS 251E'], group: 'CS major', suggestedTerm: '2B' },
      { id: 'cs-350', kind: 'course', course: 'CS 350', group: 'CS major', suggestedTerm: '3A' },
      { id: 'cs-360', kind: 'oneOf', options: ['CS 360', 'CS 365'], group: 'CS major', suggestedTerm: '3A' },
      { id: 'cs-341', kind: 'course', course: 'CS 341', group: 'CS major', suggestedTerm: '3B' },
      { id: 'cs-370', kind: 'oneOf', options: ['AMATH 242', 'CS 370', 'CS 371'], group: 'CS major', suggestedTerm: '3B' },
      { id: 'math-135', kind: 'oneOf', options: ['MATH 135', 'MATH 145'], group: 'BMath List A', suggestedTerm: '1A' },
      { id: 'math-137', kind: 'oneOf', options: ['MATH 127', 'MATH 137', 'MATH 147'], default: 'MATH 137', defaultReason: CALC_DEFAULT_REASON, group: 'BMath List A', suggestedTerm: '1A' },
      { id: 'math-136', kind: 'oneOf', options: ['MATH 106', 'MATH 136', 'MATH 146'], group: 'BMath List A', suggestedTerm: '1B' },
      { id: 'math-138', kind: 'oneOf', options: ['MATH 128', 'MATH 138', 'MATH 148'], default: 'MATH 138', defaultReason: CALC_DEFAULT_REASON, group: 'BMath List A', suggestedTerm: '1B' },
      { id: 'math-235', kind: 'oneOf', options: ['MATH 235', 'MATH 245'], group: 'BMath List A', suggestedTerm: '2A' },
      { id: 'math-237', kind: 'oneOf', options: ['MATH 237', 'MATH 247'], group: 'CS major', suggestedTerm: '2A' },
      { id: 'stat-230', kind: 'oneOf', options: ['STAT 230', 'STAT 240'], group: 'BMath List A', suggestedTerm: '2A' },
      { id: 'math-239', kind: 'oneOf', options: ['MATH 239', 'MATH 249'], group: 'CS major', suggestedTerm: '2B' },
      { id: 'stat-231', kind: 'oneOf', options: ['STAT 231', 'STAT 241'], group: 'BMath List A', suggestedTerm: '3A' },
      {
        id: 'cs-upper-1',
        kind: 'pool',
        count: 1,
        ranges: [{ subject: 'CS', from: 340, to: 398 }, { subject: 'CS', from: 440, to: 489 }],
        title: 'CS 340–398 or 440–489',
        rule: '1 course from CS 340–398 or CS 440–489.',
        group: 'Upper-year CS',
        electiveGroup: 'upper-cs',
        slotTerms: ['4A'],
        slotTermsComputed: true,
      },
      {
        id: 'cs-upper-2',
        kind: 'pool',
        count: 2,
        ranges: [{ subject: 'CS', from: 440, to: 489 }],
        title: 'CS 440–489',
        rule: '2 more courses from CS 440–489.',
        group: 'Upper-year CS',
        electiveGroup: 'upper-cs',
        slotTerms: ['4A', '4B'],
        slotTermsComputed: true,
      },
      {
        id: 'cs-upper-3',
        kind: 'pool',
        count: 1,
        ranges: [{ subject: 'CS', from: 440, to: 498 }],
        courses: ['CO 487', 'CS 499T', 'STAT 440'],
        title: 'List 1: CS 440–498, CS 499T, CO 487 or STAT 440',
        rule: '1 course from List 1: CS 440–498, CS 499T, CO 487 or STAT 440 (or a CS 600/700-level course with permission).',
        group: 'Upper-year CS',
        electiveGroup: 'upper-cs',
        slotTerms: ['4B'],
        slotTermsComputed: true,
      },
      {
        id: 'math-3',
        kind: 'pool',
        count: 3,
        ruleOnly: true,
        title: 'Math courses (ACTSC, AMATH, CO, PMATH, STAT)',
        rule: '3 more courses with subject ACTSC, AMATH, CO, PMATH or STAT. Excluded: ACTSC 221, CO 353, CO 380, CO 480, courses cross-listed with CS, courses listed as alternatives to CS courses, readings and topics courses, and courses whose requisites normally exclude Honours CS students.',
        group: 'Math',
        electiveGroup: 'math',
        slotTerms: ['3B', '4A', '4B'],
        slotTermsComputed: true,
        note: 'The suggested sequence places one math course in 3B; the other two are placed in 4A and 4B by this app.',
      },
      ...communication(),
      ...breadth(),
    ],
  },
];

// ---------------------------------------------------------------------------
// Specializations (each valid for both BCS and BMath (CS) per the Calendar's
// "Specialization is available for students in the following majors" rule)

export interface SpecializationPart {
  key: string;
  title: string;
  /** Calendar program code, e.g. "CS-Digital Hardware Specialization". */
  code: string;
  calendarId: string;
  /** Suffix of the checklist file name. */
  checklist: string;
  /** Which programs the Calendar allows this specialization for. */
  programs: string[];
  /** Requirement ids of the program this specialization removes. */
  removes?: string[];
  /** Per program: replacement terms for program requirements, from a specialization's own sequence. */
  retime?: Record<string, Record<string, Term>>;
  sources?: PlanSource[];
  notes?: string[];
  requirements: PlanRequirement[];
}

const BOTH = ['bcs', 'bmath'];

function pool(
  id: string,
  count: number,
  courses: string[],
  title: string,
  rule: string,
  extra: Partial<Extract<PlanRequirement, { kind: 'pool' }>> = {},
): PlanRequirement {
  return { id, kind: 'pool', count, courses, title, rule, group: 'Specialization', electiveGroup: 'specialization', onPath: true, ...extra };
}

export const SPECIALIZATIONS: SpecializationPart[] = [
  {
    key: 'artificial-intelligence',
    title: 'Artificial Intelligence',
    code: 'CS-Artificial Intelligence Specialization',
    calendarId: '67c9ba3a5d31977c88e4730c',
    checklist: 'ai1',
    programs: BOTH,
    notes: [
      'For the "4 of" list, at least one course must be from the Faculty of Mathematics and one from the Faculty of Engineering.',
      'No course may fill more than one requirement within the specialization; CS 497 may replace CS 492 depending on topic.',
    ],
    requirements: [
      { id: 'ai-486', kind: 'course', course: 'CS 486', group: 'Specialization' },
      { id: 'ai-492', kind: 'course', course: 'CS 492', group: 'Specialization' },
      { id: 'ai-ml', kind: 'oneOf', options: ['CS 480', 'CS 485'], group: 'Specialization' },
      pool(
        'ai-4',
        4,
        [
          'AMATH 449', 'BIOL 487', 'CO 367', 'CO 456', 'CO 463', 'CO 466', 'CS 452', 'CS 479', 'CS 480', 'CS 484',
          'CS 485', 'ECE 380', 'ECE 423', 'ECE 457C', 'ECE 481', 'ECE 486', 'ECE 488', 'ECE 495', 'MTE 544',
          'SE 380', 'STAT 341', 'STAT 440', 'STAT 441', 'STAT 444', 'SYDE 552', 'SYDE 556', 'SYDE 572',
        ],
        'AI electives',
        '4 of these, at least one from the Faculty of Mathematics and one from the Faculty of Engineering. A course used for the CS 480/485 requirement cannot count again.',
      ),
    ],
  },
  {
    key: 'bioinformatics',
    title: 'Bioinformatics',
    code: 'CS-Bioinformatics Specialization',
    calendarId: '68ac696420d1e60538f3c303',
    checklist: 'bio1',
    programs: BOTH,
    requirements: [
      'BIOL 130', 'BIOL 130L', 'BIOL 239', 'BIOL 240', 'BIOL 240L', 'BIOL 308', 'BIOL 365', 'BIOL 465',
      'CHEM 120', 'CHEM 120L', 'CHEM 123', 'CHEM 123L', 'CS 482',
    ].map((course) => ({ id: 'bio-' + course.replace(/\s/g, '').toLowerCase(), kind: 'course' as const, course, group: 'Specialization' })),
  },
  {
    key: 'business',
    title: 'Business',
    code: 'CS-Business Specialization',
    calendarId: '66e8688ffbd7ee3c7d8e1454',
    checklist: 'bus1',
    programs: BOTH,
    notes: ['Only one course from any cross-listed set may count.'],
    requirements: [
      pool('bus-2', 2, ['ACTSC 447', 'CS 348', 'CS 476', 'CS 490'], 'Business core', '2 of these 4.'),
      pool(
        'bus-approved',
        5,
        [
          'ACTSC 231', 'ACTSC 372', 'AFM 101', 'AFM 102', 'BUS 121W', 'BUS 362W', 'BUS 381W', 'BUS 491W', 'COMM 101',
          'COMM 400', 'COMM 432', 'ECON 101', 'ECON 102', 'HRM 200', 'MGMT 220', 'MSE 311', 'AFM 131', 'ARBUS 101',
          'BUS 111W', 'MSE 211', 'PSYCH 238',
        ],
        'Approved business courses',
        '2.5 units (5 courses) from this list, at least two at the 200, 300 or 400 level. No more than one of AFM 131, ARBUS 101, BUS 111W, and no more than one of MSE 211, PSYCH 238.',
      ),
    ],
  },
  {
    key: 'computational-fine-art',
    title: 'Computational Fine Art',
    code: 'CS-Computational Fine Art Specialization',
    calendarId: '678174c592ec46221922f2ad',
    checklist: 'cfa1',
    programs: BOTH,
    notes: ['Only one course from any cross-listed set may count.'],
    requirements: [
      { id: 'cfa-349', kind: 'course', course: 'CS 349', group: 'Specialization' },
      { id: 'cfa-488', kind: 'course', course: 'CS 488', group: 'Specialization' },
      { id: 'cfa-383', kind: 'oneOf', options: ['CS 383', 'FINE 383'], group: 'Specialization' },
      { id: 'cfa-fine1', kind: 'oneOf', options: ['FINE 100', 'FINE 130'], group: 'Specialization' },
      { id: 'cfa-fine2', kind: 'oneOf', options: ['FINE 228', 'FINE 247'], group: 'Specialization' },
      { id: 'cfa-vcult', kind: 'oneOf', options: ['VCULT 200', 'VCULT 257'], group: 'Specialization' },
    ],
  },
  {
    key: 'digital-hardware',
    title: 'Digital Hardware',
    code: 'CS-Digital Hardware Specialization',
    calendarId: '65f909d630e200406e55d799',
    checklist: 'dhw1',
    programs: BOTH,
    removes: ['cs-251'],
    // BMath (CS/DH) 2022–23 sequence moves MATH 237 to 2B; BCS/DH matches the BCS terms already.
    retime: { bmath: { 'math-237': '2B' } },
    sources: [
      { title: 'CS school: suggested course sequence 2022–23, BCS/DH', url: SEQ + 'scs-2022-2023-bcsdh.pdf' },
      { title: 'CS school: suggested course sequence 2022–23, BMath (CS/DH)', url: SEQ + 'scs-2022-2023-bmath-csdh-.pdf' },
    ],
    notes: [
      'Calendar: "ECE222 replaces the CS251 requirement in the computer science major."',
      'Graduates of this specialization do not qualify for the professional engineering designation.',
      'Entry: apply during 1A and finish 1A with a cumulative average of at least 75%. Enrolment is limited.',
      'The 2026 checklist recommends ECE 455 as an elective and PHYS 121 as a science breadth course.',
    ],
    requirements: [
      { id: 'dh-gene', kind: 'oneOf', options: ['GENE 123', 'MTE 120'], group: 'Digital Hardware', suggestedTerm: '2A' },
      { id: 'dh-124', kind: 'course', course: 'ECE 124', group: 'Digital Hardware', suggestedTerm: '2B' },
      { id: 'dh-222', kind: 'course', course: 'ECE 222', group: 'Digital Hardware', suggestedTerm: '3A' },
      { id: 'dh-224', kind: 'oneOf', options: ['ECE 224', 'MTE 325'], group: 'Digital Hardware', suggestedTerm: '3B' },
      { id: 'dh-327', kind: 'course', course: 'ECE 327', group: 'Digital Hardware', suggestedTerm: '4A' },
      { id: 'dh-423', kind: 'course', course: 'ECE 423', group: 'Digital Hardware', suggestedTerm: '4B' },
      { id: 'dh-arch', kind: 'oneOf', options: ['CS 450', 'ECE 320'], group: 'Digital Hardware', suggestedTerm: '4B' },
      pool('dh-systems', 2, ['CS 452', 'CS 454', 'CS 456', 'CS 457'], 'Systems', '2 of these 4.', { group: 'Digital Hardware' }),
    ],
  },
  {
    key: 'game-design',
    title: 'Game Design',
    code: 'CS-Game Design Specialization',
    calendarId: '663e208416a004a757b58183',
    checklist: 'gd1',
    programs: BOTH,
    requirements: [
      { id: 'gd-204', kind: 'course', course: 'DAC 204', group: 'Specialization' },
      { id: 'gd-305', kind: 'course', course: 'DAC 305', group: 'Specialization' },
      pool(
        'gd-design',
        1,
        ['COMMST 149', 'DAC 209', 'DAC 302', 'DAC 309', 'ENGL 392A', 'ENGL 392B', 'ENGL 408C', 'FINE 247', 'THPERF 149'],
        'Design practice',
        '1 of these.',
      ),
      pool(
        'gd-media',
        1,
        ['COMMST 210', 'COMMST 339', 'COMMST 430', 'COMMST 435', 'ENGL 293', 'GSJ 205', 'SOC 324'],
        'Media and culture',
        '1 of these.',
      ),
      { id: 'gd-games', kind: 'oneOf', options: ['COMMST 235', 'ENGL 294'], group: 'Specialization' },
      pool('gd-cs', 2, ['CS 449', 'CS 454', 'CS 488'], 'CS for games', '2 of these 3.'),
    ],
  },
  {
    key: 'human-computer-interaction',
    title: 'Human-Computer Interaction',
    code: 'CS-Human-Computer Interaction Specialization',
    calendarId: '678174f412708a3fc23e7771',
    checklist: 'hci1',
    programs: BOTH,
    notes: ['Only one course from any cross-listed set may count.'],
    requirements: [
      { id: 'hci-349', kind: 'course', course: 'CS 349', group: 'Specialization' },
      { id: 'hci-449', kind: 'course', course: 'CS 449', group: 'Specialization' },
      pool(
        'hci-society',
        1,
        [
          'BET 360', 'CS 492', 'GSJ 205', 'MSE 442', 'PACS 315', 'SOC 232', 'STV 202', 'STV 205', 'STV 208', 'STV 210',
          'STV 302', 'STV 304', 'STV 305', 'STV 306',
        ],
        'Technology and society',
        '1 of these.',
      ),
      pool(
        'hci-human',
        2,
        [
          'ENGL 108D', 'ENGL 293', 'ENGL 295', 'FINE 100', 'FINE 150', 'INTEG 121', 'INTEG 251', 'KIN 320', 'PSYCH 207',
          'PSYCH 261', 'STAT 332', 'STAT 430', 'VCULT 257',
        ],
        'Human side',
        '2 of these.',
      ),
      pool(
        'hci-cs',
        2,
        [
          'CS 454', 'CS 480', 'CS 484', 'CS 486', 'CS 488', 'CS 445', 'ECE 451', 'SE 463', 'CS 446', 'ECE 452', 'SE 464',
          'CS 447', 'ECE 453', 'SE 465', 'CS 453', 'CS 459',
        ],
        'CS electives',
        '2 of these. No more than one of CS 445/ECE 451/SE 463, one of CS 446/ECE 452/SE 464, one of CS 447/ECE 453/SE 465, and one of CS 453/CS 459.',
      ),
    ],
  },
  {
    key: 'software-engineering',
    title: 'Software Engineering',
    code: 'CS-Software Engineering Specialization',
    calendarId: '69973b335e731ab599536efb',
    checklist: 'se1',
    programs: BOTH,
    notes: [
      'Graduates of this specialization do not qualify for the professional engineering designation.',
      'No more than one of CS 453 or CS 459 may count.',
    ],
    requirements: [
      pool(
        'se-society',
        1,
        [
          'BET 360', 'BET 420', 'CS 492', 'ENVS 205', 'GEOG 207', 'GEOG 306', 'GSJ 205', 'MSE 422', 'MSE 442', 'PACS 315',
          'SCI 205', 'SOC 232', 'SOC 324', 'STV 202', 'STV 205', 'STV 306',
        ],
        'Technology and society',
        '1 of these.',
      ),
      pool('se-3xx', 2, ['CS 343', 'CS 346', 'CS 348', 'CS 349'], 'Software development', '2 of these 4.'),
      pool(
        'se-4xx',
        2,
        [
          'CS 442', 'CS 444', 'CS 448', 'CS 449', 'CS 450', 'CS 451', 'CS 452', 'CS 453', 'CS 454', 'CS 456', 'CS 457',
          'CS 459', 'CS 480', 'CS 484', 'CS 486', 'CS 488',
        ],
        'Systems and applications',
        '2 of these.',
      ),
      { id: 'se-445', kind: 'oneOf', options: ['CS 445', 'ECE 451'], group: 'Specialization' },
      { id: 'se-446', kind: 'oneOf', options: ['CS 446', 'ECE 452'], group: 'Specialization' },
      { id: 'se-447', kind: 'oneOf', options: ['CS 447', 'ECE 453'], group: 'Specialization' },
    ],
  },
];

export const CALENDAR_URL = CAL;
export const CHECKLIST_URL = CHECKLIST;
