// npm run data:plans
// Writes data/plans/<program>--<specialization>.json and data/plans/index.json from the
// hand-written requirements in data/plan-parts.ts.

import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CALENDAR_URL, CALENDAR_YEAR, CHECKLIST_URL, PROGRAMS, SPECIALIZATIONS } from '../data/plan-parts';
import type { Plan, PlanIndexEntry, PlanRequirement } from '../src/lib/types';

const OUT = join(import.meta.dirname, '..', 'data', 'plans');
mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(OUT)) if (f.endsWith('.json')) rmSync(join(OUT, f));

const index: PlanIndexEntry[] = [];

for (const program of PROGRAMS) {
  const specs = [null, ...SPECIALIZATIONS.filter((s) => s.programs.includes(program.key))];
  for (const spec of specs) {
    const specKey = spec?.key ?? 'none';
    const id = `${program.key}--${specKey}`;
    const removed = new Set(spec?.removes ?? []);
    const retime = spec?.retime?.[program.key] ?? {};
    const requirements: PlanRequirement[] = program.requirements
      .filter((r) => !removed.has(r.id))
      .map((r) => (retime[r.id] && r.kind !== 'pool' ? { ...r, suggestedTerm: retime[r.id] } : r));
    if (spec) requirements.push(...spec.requirements);

    const checklist = `${CHECKLIST_URL}2026-present-${program.checklistStem}-${spec?.checklist ?? 'final1'}.pdf`;
    const plan: Plan = {
      id,
      program: program.key,
      programTitle: program.title,
      specialization: specKey,
      specializationTitle: spec?.title ?? 'None',
      calendarYear: CALENDAR_YEAR,
      sources: [
        ...program.sources,
        ...(spec ? [{ title: `Calendar 2026–27: ${spec.title} Specialization`, url: CALENDAR_URL + spec.calendarId }] : []),
        ...(spec?.sources ?? []),
        { title: `CS school checklist: 2026–present ${program.short}${spec ? ' + ' + spec.title : ''}`, url: checklist },
      ],
      notes: [...program.notes, ...(spec?.notes ?? [])],
      memberships: [program.code, ...(spec ? [spec.code] : [])],
      requirements,
    };
    writeFileSync(join(OUT, `${id}.json`), JSON.stringify(plan, null, 2) + '\n');
    index.push({
      id,
      program: program.key,
      programTitle: program.title,
      specialization: specKey,
      specializationTitle: plan.specializationTitle,
    });
  }
}

writeFileSync(join(OUT, 'index.json'), JSON.stringify(index, null, 2) + '\n');
console.log(`Wrote ${index.length} plan files to data/plans/`);
