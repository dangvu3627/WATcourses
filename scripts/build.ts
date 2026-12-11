// npm run data:build
//
// Reads the snapshot in data/snapshot/ and the plan files in data/plans/, parses every requisite,
// and writes the static data the app reads:
//   data/build/catalog.json      courses with parsed requisite trees
//   data/build/parse-report.md   requisites the parser could not fully read
// Fails (exit 1) if a plan names a course not in the catalog, the prerequisite graph has a cycle,
// a suggested term comes before a prerequisite's term, or fewer than 95% of the requisites of
// courses named in the plans parse fully.
//
// Source: the Open Data API snapshot when present (data/snapshot/openapi-courses.json), else the
// Calendar snapshot. Force one with --source=calendar or --source=openapi.

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Catalog, Course, Plan } from '../src/lib/types';
import { normalizeCode, splitCode } from '../src/lib/codes';
import { parseRequirementsText } from '../src/lib/parseText';
import { parseCalendarRules } from '../src/lib/parseCalendar';
import { describe, hasRaw, rawTexts, requisiteCodes, splitReq } from '../src/lib/reqTree';
import { findCycles, poolOptions, resolvePlan, sameTermPrereqs, termViolations } from '../src/lib/graph';

const ROOT = join(import.meta.dirname, '..');
const SNAP = join(ROOT, 'data', 'snapshot');
const OUT = join(ROOT, 'data', 'build');
const CAL_COURSE_URL = 'https://uwaterloo.ca/academic-calendar/undergraduate-studies/catalog#/courses/view/';

const forced = process.argv.find((a) => a.startsWith('--source='))?.split('=')[1];
const useApi = forced ? forced === 'openapi' : existsSync(join(SNAP, 'openapi-courses.json'));

const errors: string[] = [];
const warnings: string[] = [];

// ---------------------------------------------------------------------------
// Courses

function htmlToText(html: string | undefined): string {
  if (!html) return '';
  return html
    .replace(/<li[^>]*>/g, '\n• ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n+/g, '\n')
    .trim();
}

const courses: Record<string, Course> = {};
let sourceDetail: string;

if (useApi) {
  const snap = JSON.parse(readFileSync(join(SNAP, 'openapi-courses.json'), 'utf8'));
  sourceDetail = `UW Open Data API v3, terms ${snap.terms.join(', ')}, fetched ${snap.fetchedAt}`;
  for (const c of snap.courses) {
    const req = parseRequirementsText(c.requirementsDescription);
    const { subject, number } = splitCode(c.code);
    courses[c.code] = {
      code: c.code,
      subject,
      catalogNumber: c.code.split(' ')[1] ?? String(number),
      title: c.title,
      description: c.description ?? undefined,
      requisiteText: c.requirementsDescription ?? '',
      req,
      fullyParsed: !hasRaw(req),
      source: 'openapi',
    };
  }
} else {
  const snap = JSON.parse(readFileSync(join(SNAP, 'calendar-courses.json'), 'utf8'));
  sourceDetail = `${snap.catalogTitle}, fetched ${snap.fetchedAt}`;
  for (const c of snap.courses) {
    const req = parseCalendarRules(c);
    const { subject } = splitCode(c.code);
    const text = [
      c.prerequisites && 'Prerequisites:\n' + htmlToText(c.prerequisites),
      c.corequisites && 'Corequisites:\n' + htmlToText(c.corequisites),
      c.antirequisites && 'Antirequisites:\n' + htmlToText(c.antirequisites),
    ]
      .filter(Boolean)
      .join('\n');
    courses[c.code] = {
      code: c.code,
      subject,
      catalogNumber: c.code.split(' ')[1],
      title: c.title,
      description: c.description,
      requisiteText: text,
      req,
      fullyParsed: !hasRaw(req),
      source: 'calendar',
      url: CAL_COURSE_URL + c.id,
    };
  }
}

// Units come from the Calendar snapshot for either source: the Open Data text has no course weight.
{
  const calPath = join(SNAP, 'calendar-courses.json');
  const cal = existsSync(calPath) ? JSON.parse(readFileSync(calPath, 'utf8')) : { courses: [] };
  const units = new Map<string, number>(
    cal.courses.filter((c: { units?: number }) => typeof c.units === 'number').map((c: { code: string; units: number }) => [c.code, c.units]),
  );
  let missing = 0;
  for (const c of Object.values(courses)) {
    const u = units.get(c.code);
    if (u !== undefined) c.units = u;
    else missing++;
  }
  if (missing) warnings.push(`${missing} courses have no Calendar unit value; the app assumes 0.5 (0.25 for labs)`);
}

const catalog: Catalog = {
  generatedAt: new Date().toISOString(),
  source: useApi ? 'openapi' : 'calendar',
  sourceDetail,
  courses,
};

// ---------------------------------------------------------------------------
// Plans

const planDir = join(ROOT, 'data', 'plans');
const plans: Plan[] = readdirSync(planDir)
  .filter((f) => f.endsWith('.json') && f !== 'index.json')
  .sort()
  .map((f) => JSON.parse(readFileSync(join(planDir, f), 'utf8')));

const planNamed = new Set<string>();
for (const plan of plans) {
  if (!plan.sources?.length) errors.push(`${plan.id}: no sources cited`);
  for (const r of plan.requirements) {
    const named = r.kind === 'course' ? [r.course] : r.kind === 'oneOf' ? r.options : (r.courses ?? []);
    for (const code of named) {
      if (normalizeCode(code) !== code) errors.push(`${plan.id}: "${code}" is not a course code`);
      planNamed.add(code);
      if (!courses[code]) errors.push(`${plan.id}: requirement ${r.id} names ${code}, which is not in the catalog`);
    }
    if (r.kind === 'pool' && !r.ruleOnly && poolOptions(r, catalog).length === 0) {
      errors.push(`${plan.id}: pool ${r.id} has no options in the catalog`);
    }
  }
}

// Catalog-wide prerequisite cycles: every course a prerequisite tree names, as an edge.
{
  const edges = Object.values(courses).flatMap((c) =>
    requisiteCodes(splitReq(c.req).prereq)
      .filter((p) => courses[p])
      .map((p) => ({ from: p, to: c.code, kind: 'prereq' as const })),
  );
  for (const cycle of findCycles({ edges })) {
    errors.push(`Prerequisite cycle in the catalog: ${cycle.join(' → ')}`);
  }
}

// Per plan, with default choices: cycles and term order.
for (const plan of plans) {
  const graph = resolvePlan(plan, catalog);
  for (const cycle of findCycles(graph)) errors.push(`${plan.id}: prerequisite cycle ${cycle.join(' → ')}`);
  for (const v of termViolations(graph)) {
    const n = graph.nodes.get(v.course)!;
    const msg = `${plan.id}: ${v.course} (${v.term}${n.termComputed ? ', computed' : ''}) comes before its prerequisite ${v.prereq} (${v.prereqTerm})`;
    errors.push(msg);
  }
  for (const s of sameTermPrereqs(graph)) {
    warnings.push(`${plan.id}: ${s.course} and its prerequisite ${s.prereq} are both in ${s.term}`);
  }
  for (const n of graph.nodes.values()) {
    if (n.restrictedNote) warnings.push(`${plan.id}: plan requires ${n.code}, but the Calendar restricts it: ${n.restrictedNote.join('; ')}`);
  }
}

// ---------------------------------------------------------------------------
// Parse report

const named = [...planNamed].filter((c) => courses[c]);
const withReq = named.filter((c) => courses[c].requisiteText.trim());
const namedFull = withReq.filter((c) => courses[c].fullyParsed);
const all = Object.values(courses).filter((c) => c.requisiteText.trim());
const allFull = all.filter((c) => c.fullyParsed);
const pct = (a: number, b: number) => (b === 0 ? 100 : (100 * a) / b);
const namedPct = pct(namedFull.length, withReq.length);
if (namedPct < 95) errors.push(`Only ${namedPct.toFixed(1)}% of requisites of plan courses parse fully (need 95%)`);

const lines = [
  '# Parse report',
  '',
  `Source: ${sourceDetail}`,
  '',
  `- Courses named in the plans with requisites: ${withReq.length}; parsed fully: ${namedFull.length} (${namedPct.toFixed(1)}%)`,
  `- All courses in the snapshot with requisites: ${all.length}; parsed fully: ${allFull.length} (${pct(allFull.length, all.length).toFixed(1)}%)`,
  '',
  'Anything listed below keeps its raw text in the app\'s side panel.',
  '',
  '## Not fully parsed',
  '',
];
for (const c of all.filter((x) => !x.fullyParsed).sort((a, b) => a.code.localeCompare(b.code))) {
  lines.push(`### ${c.code}${planNamed.has(c.code) ? ' (named in a plan)' : ''}`, '');
  for (const r of rawTexts(c.req)) lines.push(`- Unread: \`${r}\``);
  lines.push(`- Parsed as: ${describe(c.req)}`, '');
}
lines.push('## Build warnings', '', ...(warnings.length ? [...new Set(warnings)].map((w) => `- ${w}`) : ['None.']), '');

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'catalog.json'), JSON.stringify(catalog) + '\n');
writeFileSync(join(OUT, 'parse-report.md'), lines.join('\n'));

console.log(`Source: ${sourceDetail}`);
console.log(`Catalog: ${Object.keys(courses).length} courses; ${plans.length} plans`);
console.log(`Plan courses parsed fully: ${namedFull.length}/${withReq.length} (${namedPct.toFixed(1)}%)`);
console.log(`All courses parsed fully: ${allFull.length}/${all.length} (${pct(allFull.length, all.length).toFixed(1)}%)`);
console.log(`Warnings: ${new Set(warnings).size} (see data/build/parse-report.md)`);
if (errors.length) {
  console.error(`\n${errors.length} build check(s) failed:`);
  for (const e of [...new Set(errors)]) console.error('  ✗ ' + e);
  process.exit(1);
}
console.log('All build checks passed.');
