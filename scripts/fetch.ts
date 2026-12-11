// npm run data:fetch
//
// Downloads course data into data/snapshot/. Two sources:
//
//  1. UW Open Data API v3 (when UW_API_KEY is set in .env): GET /v3/Terms, then GET
//     /v3/Courses/{termCode} for the last three terms, merged so courses not offered this term
//     still appear. Written to data/snapshot/openapi-courses.json.
//  2. The 2026–27 Undergraduate Calendar's public catalog (no key needed): each course's
//     requisite markup. Written to data/snapshot/calendar-courses.json.
//
// Both are limited to the courses the plans name, their pools, and every course reachable
// through their prerequisites and corequisites. The browser never sees the key: only this
// script reads .env.

import 'dotenv/config';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CourseRange, Plan } from '../src/lib/types';
import { normalizeCode, splitCode } from '../src/lib/codes';
import { extractCodes } from '../src/lib/parseText';

const ROOT = join(import.meta.dirname, '..');
const SNAPSHOT = join(ROOT, 'data', 'snapshot');
const CALENDAR_TITLE = process.env.CALENDAR_TITLE ?? '2026-2027 Undergraduate Studies Academic Calendar';
const KUALI = 'https://uwaterloocm.kuali.co/api/v1/catalog';
const OPENAPI = 'https://openapi.data.uwaterloo.ca/v3';

// ---------------------------------------------------------------------------
// Seeds from the plans

function loadPlans(): Plan[] {
  const dir = join(ROOT, 'data', 'plans');
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json') && f !== 'index.json')
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Plan);
}

function planSeeds(plans: Plan[]): { codes: Set<string>; ranges: CourseRange[] } {
  const codes = new Set<string>();
  const ranges: CourseRange[] = [];
  for (const plan of plans) {
    for (const r of plan.requirements) {
      if (r.kind === 'course') codes.add(r.course);
      if (r.kind === 'oneOf') r.options.forEach((c) => codes.add(c));
      if (r.kind === 'pool') {
        r.courses?.forEach((c) => codes.add(c));
        r.ranges?.forEach((g) => ranges.push(g));
      }
    }
  }
  return { codes, ranges };
}

function inRanges(code: string, ranges: CourseRange[]): boolean {
  const { subject, number } = splitCode(code);
  return ranges.some((r) => r.subject === subject && number >= r.from && number <= r.to);
}

// ---------------------------------------------------------------------------
// HTTP helpers

async function getJson<T>(url: string, headers: Record<string, string> = {}, tries = 4): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { accept: 'application/json', ...headers } });
      if (res.status === 404) throw Object.assign(new Error(`404 ${url}`), { fatal: true });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
      return (await res.json()) as T;
    } catch (err) {
      if ((err as { fatal?: boolean }).fatal || attempt >= tries) throw err;
      await new Promise((r) => setTimeout(r, 500 * attempt));
    }
  }
}

async function pool<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

// ---------------------------------------------------------------------------
// Calendar (Kuali catalog)

interface KualiCatalog {
  _id: string;
  title: string;
}
interface KualiCourseSummary {
  __catalogCourseId: string;
  pid: string;
  id: string;
  title: string;
}
interface KualiCourse {
  pid: string;
  id: string;
  title: string;
  description?: string;
  prerequisites?: string;
  corequisites?: string;
  antirequisites?: string;
  /** Course weight, e.g. { value: "0.25" } for a lab. */
  credits?: { value?: string; credits?: { min?: string; max?: string } };
}

/** Units (course weight) from a Kuali course page: 0.5 for most courses, 0.25 for labs. */
function kualiUnits(d: KualiCourse): number | undefined {
  const v = parseFloat(d.credits?.value ?? d.credits?.credits?.max ?? '');
  return Number.isNaN(v) ? undefined : v;
}

/** Remove markup noise that carries no meaning: comments, inline styles, link targets, credit counts. */
function compactHtml(html: string | undefined): string | undefined {
  if (!html) return undefined;
  return html
    .replace(/<!-- -->/g, '')
    .replace(/ style="[^"]*"/g, '')
    .replace(/ target="_blank"/g, '')
    .replace(/<span>\(\d+\.\d+\)<\/span>/g, '')
    .replace(/\s+/g, ' ');
}

/** Course codes a Calendar rule links to or names as text. */
function htmlCodes(html: string | undefined): string[] {
  if (!html) return [];
  const out: string[] = [];
  for (const m of html.matchAll(/>([A-Z]{2,8}\d{3}[A-Z]{0,2})</g)) {
    const c = normalizeCode(m[1]);
    if (c) out.push(c);
  }
  for (const m of html.matchAll(/following: ([^<]+)</g)) out.push(...extractCodes(m[1].replace(/([A-Z])(\d)/g, '$1 $2')));
  return out;
}

async function fetchCalendar(plans: Plan[]): Promise<void> {
  const catalogs = await getJson<KualiCatalog[]>(`${KUALI}/public/catalogs`);
  const catalog = catalogs.find((c) => c.title === CALENDAR_TITLE);
  if (!catalog) throw new Error(`Calendar "${CALENDAR_TITLE}" not found`);
  console.log(`Calendar: ${catalog.title} (${catalog._id})`);

  const summaries = await getJson<KualiCourseSummary[]>(`${KUALI}/courses/${catalog._id}`);
  const byCode = new Map<string, KualiCourseSummary>();
  for (const s of summaries) {
    const code = normalizeCode(s.__catalogCourseId);
    if (code) byCode.set(code, s);
  }
  console.log(`  ${byCode.size} courses in the catalog`);

  const { codes, ranges } = planSeeds(plans);
  for (const code of byCode.keys()) if (inRanges(code, ranges)) codes.add(code);

  const fetched = new Map<string, KualiCourse>();
  const missing = new Set<string>();
  let frontier = [...codes];
  while (frontier.length) {
    const batch = frontier.filter((c) => !fetched.has(c) && !missing.has(c));
    frontier = [];
    const results = await pool(batch, 8, async (code) => {
      const s = byCode.get(code);
      if (!s) {
        missing.add(code);
        return null;
      }
      const detail = await getJson<KualiCourse>(`${KUALI}/course/${catalog._id}/${s.pid}`);
      return { code, detail };
    });
    for (const r of results) {
      if (!r) continue;
      fetched.set(r.code, r.detail);
      for (const c of [...htmlCodes(r.detail.prerequisites), ...htmlCodes(r.detail.corequisites)]) {
        if (!fetched.has(c) && !missing.has(c)) frontier.push(c);
      }
    }
    process.stdout.write(`  fetched ${fetched.size}\r`);
  }
  console.log(`  fetched ${fetched.size} course pages; ${missing.size} referenced codes are not in this Calendar`);

  const courses = [...fetched.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, d]) => ({
      code,
      id: d.id,
      pid: d.pid,
      title: d.title,
      units: kualiUnits(d),
      description: d.description,
      prerequisites: compactHtml(d.prerequisites),
      corequisites: compactHtml(d.corequisites),
      antirequisites: compactHtml(d.antirequisites),
    }));
  write('calendar-courses.json', {
    source: 'calendar',
    fetchedAt: new Date().toISOString(),
    catalogId: catalog._id,
    catalogTitle: catalog.title,
    url: 'https://uwaterloo.ca/academic-calendar/undergraduate-studies/catalog',
    notInCalendar: [...missing].sort(),
    courses,
  });
}

// ---------------------------------------------------------------------------
// Open Data API v3

interface ApiTerm {
  termCode: string;
  name: string;
  termBeginDate: string;
}
interface ApiCourse {
  courseId: string;
  termCode: string;
  subjectCode: string;
  catalogNumber: string;
  title: string;
  description: string | null;
  requirementsDescription: string | null;
  associatedAcademicCareer: string;
}

async function fetchOpenApi(plans: Plan[], key: string): Promise<void> {
  const headers = { 'X-API-KEY': key };
  const terms = await getJson<ApiTerm[]>(`${OPENAPI}/Terms`, headers);
  // termCode is 1 + two-digit year + start month (1269 = Fall 2026). We don't rely on that:
  // the latest three terms that have begun are chosen by their begin date.
  const now = Date.now();
  const recent = terms
    .filter((t) => Date.parse(t.termBeginDate) <= now)
    .sort((a, b) => Date.parse(b.termBeginDate) - Date.parse(a.termBeginDate))
    .slice(0, 3);
  console.log(`Open Data API terms: ${recent.map((t) => `${t.termCode} ${t.name}`).join(', ')}`);

  const merged = new Map<string, ApiCourse>();
  // Oldest first so the newest term's text wins.
  for (const term of [...recent].reverse()) {
    const list = await getJson<ApiCourse[]>(`${OPENAPI}/Courses/${term.termCode}`, headers);
    for (const c of list) {
      if (c.associatedAcademicCareer !== 'UG') continue;
      const code = normalizeCode(`${c.subjectCode} ${c.catalogNumber}`);
      if (code) merged.set(code, c);
    }
    console.log(`  ${term.termCode}: ${list.length} courses`);
  }

  const { codes, ranges } = planSeeds(plans);
  for (const code of merged.keys()) if (inRanges(code, ranges)) codes.add(code);
  const keep = new Set<string>();
  const queue = [...codes];
  while (queue.length) {
    const code = queue.pop()!;
    if (keep.has(code) || !merged.has(code)) continue;
    keep.add(code);
    const text = merged.get(code)!.requirementsDescription ?? '';
    const reqPart = text.split(/Antireq:/i)[0];
    for (const c of extractCodes(reqPart)) if (!keep.has(c)) queue.push(c);
  }

  write('openapi-courses.json', {
    source: 'openapi',
    fetchedAt: new Date().toISOString(),
    terms: recent.map((t) => t.termCode),
    courses: [...keep].sort().map((code) => {
      const c = merged.get(code)!;
      return {
        code,
        termCode: c.termCode,
        title: c.title,
        description: c.description,
        requirementsDescription: c.requirementsDescription,
      };
    }),
  });
}

function write(name: string, data: unknown): void {
  mkdirSync(SNAPSHOT, { recursive: true });
  writeFileSync(join(SNAPSHOT, name), JSON.stringify(data, null, 1) + '\n');
  console.log(`  wrote data/snapshot/${name}`);
}

// ---------------------------------------------------------------------------

const plans = loadPlans();
const key = process.env.UW_API_KEY?.trim();
const only = process.argv.find((a) => a.startsWith('--source='))?.split('=')[1];

if (only !== 'openapi') await fetchCalendar(plans);
if (only !== 'calendar') {
  if (key) await fetchOpenApi(plans, key);
  else console.log('UW_API_KEY not set: skipped the Open Data API (the Calendar snapshot is enough to build).');
}
